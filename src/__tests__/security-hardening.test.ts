import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { Hono } from 'hono';
import type Database from 'better-sqlite3';
import { createDb } from '../store/db.js';
import { CodeStore, store } from '../store/index.js';
import { CodeWriter } from '../store/writer.js';
import { codeRoutes } from '../routes/code.js';
import { jurisdictionsRoutes } from '../routes/jurisdictions.js';
import { registryStore } from '../registry/store.js';
import { scrubQueryParams } from '../request-log.js';
import { parseSafetyResponse, stripJsonFences } from '../scripts/triage-feedback.js';

describe('W4A4-03: code route ?format=html sandboxing headers', () => {
  const app = new Hono();
  app.route('/api/v1/jurisdictions', codeRoutes);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sets CSP sandbox and X-Content-Type-Options: nosniff on ?format=html', async () => {
    vi.spyOn(store, 'getJurisdiction').mockReturnValue({
      id: 'ca-test',
      name: 'Test, CA',
      type: 'city',
      state: 'CA',
      parentId: null,
      fips: null,
      publisher: { name: 'municode', sourceId: '1', url: 'https://example.com' },
      lastCrawled: '2026-01-01T00:00:00Z',
      lastUpdated: '2026-01-01T00:00:00Z',
    });
    vi.spyOn(store, 'hasUsableToc').mockReturnValue(true);
    vi.spyOn(store, 'getCodeHtml').mockReturnValue('<script>alert(1)</script><p>Code text</p>');

    const res = await app.request('http://localhost/api/v1/jurisdictions/ca-test/code/title-1/sec-1?format=html');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('W4A4-06: IP address omission from public listFeedback and listAnnotations', () => {
  let db: Database.Database;
  let memStore: CodeStore;
  let writer: CodeWriter;

  beforeAll(async () => {
    db = createDb(':memory:');
    memStore = new CodeStore(db);
    writer = new CodeWriter(db);
    await writer.updateRegistry({
      id: 'sec-test-city',
      name: 'Sec Test City, TS',
      type: 'city',
      state: 'TS',
      parentId: null,
      fips: null,
      publisher: { name: 'municode', sourceId: '1', url: 'https://example.com' },
      lastCrawled: '2026-01-01T00:00:00Z',
      lastUpdated: '2026-01-01T00:00:00Z',
    });
  });

  afterAll(() => {
    db.close();
  });

  it('omits ip_address from listFeedback while preserving countRecentFeedback', () => {
    writer.createFeedback({
      jurisdictionId: 'sec-test-city',
      path: 'title-1/sec-1',
      reportType: 'wrong_text',
      description: 'Test',
      ipAddress: '203.0.113.42',
    });

    const rows = memStore.listFeedback({ jurisdictionId: 'sec-test-city' });
    expect(rows.length).toBe(1);
    expect('ip_address' in rows[0]).toBe(false);
    expect(memStore.countRecentFeedback('203.0.113.42', 60)).toBe(1);
  });

  it('omits ip_address from listAnnotations while preserving countRecentAnnotations', () => {
    writer.createAnnotation({
      jurisdictionId: 'sec-test-city',
      path: 'title-1/sec-1',
      url: 'https://justice.gov/sec-test',
      title: 'DOJ Note',
      sourceDomain: 'justice.gov',
      annotationType: 'government_guidance',
      ipAddress: '203.0.113.99',
      status: 'approved',
    });

    const rows = memStore.listAnnotations({ jurisdictionId: 'sec-test-city', path: 'title-1/sec-1' });
    expect(rows.length).toBe(1);
    expect('ip_address' in rows[0]).toBe(false);
    expect(memStore.countRecentAnnotations('203.0.113.99', 60)).toBe(1);
  });
});

describe('W4A4-06: recrawl Bearer auth and query scrubbing', () => {
  const app = new Hono();
  app.route('/api/v1/jurisdictions', jurisdictionsRoutes);
  const originalSecret = process.env.ADMIN_SECRET;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalSecret === undefined) {
      delete process.env.ADMIN_SECRET;
    } else {
      process.env.ADMIN_SECRET = originalSecret;
    }
  });

  it('fails closed when ADMIN_SECRET is unset', async () => {
    delete process.env.ADMIN_SECRET;
    const res = await app.request('http://localhost/api/v1/jurisdictions/ca-test/recrawl', {
      method: 'POST',
      headers: { Authorization: 'Bearer anything' },
    });
    expect(res.status).toBe(401);
  });

  it('rejects ?secret= query parameter auth', async () => {
    process.env.ADMIN_SECRET = 'super-secret-value';
    const res = await app.request(
      'http://localhost/api/v1/jurisdictions/ca-test/recrawl?secret=super-secret-value',
      { method: 'POST' },
    );
    expect(res.status).toBe(401);
  });

  it('rejects wrong Bearer token and accepts matching Bearer token', async () => {
    process.env.ADMIN_SECRET = 'super-secret-value';
    vi.spyOn(registryStore, 'getById').mockReturnValue(undefined);

    const wrong = await app.request('http://localhost/api/v1/jurisdictions/ca-test/recrawl', {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-secret' },
    });
    expect(wrong.status).toBe(401);

    const valid = await app.request('http://localhost/api/v1/jurisdictions/ca-test/recrawl', {
      method: 'POST',
      headers: { Authorization: 'Bearer super-secret-value' },
    });
    // Auth succeeded and reached registry lookup (404 for unknown id)
    expect(valid.status).toBe(404);
  });

  it('scrubs sensitive query keys while keeping normal query params', () => {
    const scrubbed = scrubQueryParams({
      secret: 'abc',
      token: 'def',
      key: 'ghi',
      password: 'jkl',
      authorization: 'Bearer xyz',
      api_key: '123',
      q: 'zoning',
      state: 'CA',
      format: 'html',
    });

    expect(scrubbed.secret).toBe('[REDACTED]');
    expect(scrubbed.token).toBe('[REDACTED]');
    expect(scrubbed.key).toBe('[REDACTED]');
    expect(scrubbed.password).toBe('[REDACTED]');
    expect(scrubbed.authorization).toBe('[REDACTED]');
    expect(scrubbed.api_key).toBe('[REDACTED]');
    expect(scrubbed.q).toBe('zoning');
    expect(scrubbed.state).toBe('CA');
    expect(scrubbed.format).toBe('html');
  });
});

describe('W4A4-11: triage-feedback safety parser fails closed', () => {
  it('strips json markdown fences cleanly', () => {
    expect(stripJsonFences('```json\n{"safe": true, "reason": "ok"}\n```')).toBe(
      '{"safe": true, "reason": "ok"}',
    );
  });

  it('parses valid raw and fenced JSON verdicts', () => {
    expect(parseSafetyResponse('{"safe": true, "reason": "legitimate bug report"}')).toEqual({
      safe: true,
      reason: 'legitimate bug report',
    });
    expect(parseSafetyResponse('```json\n{"safe": false, "reason": "prompt injection"}\n```')).toEqual({
      safe: false,
      reason: 'prompt injection',
    });
  });

  it('fails closed on invalid JSON, non-boolean safe field, or empty string', () => {
    expect(parseSafetyResponse('not json at all')).toEqual({
      safe: false,
      reason: 'Safety check parse error',
    });
    expect(parseSafetyResponse('{"safe": "yes"}')).toEqual({
      safe: false,
      reason: 'Safety check parse error',
    });
    expect(parseSafetyResponse('')).toEqual({
      safe: false,
      reason: 'Safety check parse error',
    });
  });
});

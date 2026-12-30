import { afterEach, beforeEach, expect, it } from 'vitest';
import { runCrawl } from '../crawlers/pipeline.js';
import { getDb, resetDb } from '../store/db.js';
import { CodeStore } from '../store/index.js';
import type { CrawlerAdapter, Jurisdiction } from '../types.js';

const jurisdiction: Jurisdiction = {
  id: 'test-town', name: 'Test Town', type: 'city', state: 'WA', parentId: null, fips: null,
  publisher: { name: 'municode', sourceId: '1', url: 'https://example.org' },
  lastCrawled: '', lastUpdated: '',
};
const crawler: CrawlerAdapter = {
  publisherName: 'municode',
  async *listJurisdictions() { yield jurisdiction; },
  async fetchToc() {
    return ['1', '2'].map(id => ({
      id, title: 'Section ' + id, level: 'section' as const, hasContent: true, children: [],
    }));
  },
  async fetchSection(_, id) {
    if (id === '2') throw new Error('Unavailable');
    return { html: '<p>Text</p>', fetchedAt: new Date().toISOString(), sourceUrl: 'https://example.org' };
  },
};

beforeEach(() => { getDb(':memory:'); });
afterEach(() => resetDb());

it('reports partial results, then counts cached and repaired sections on retry', async () => {
  const store = new CodeStore(getDb());
  expect(store.getSectionCoverage(jurisdiction.id).status).toBe('unknown');
  const partial = await runCrawl(crawler, { jurisdiction });
  expect(partial.phase).toBe('partial');
  expect(store.getSectionCoverage(jurisdiction.id)).toEqual({
    status: 'partial', expected: 2, stored: 1, missing: 1,
  });

  const repaired = await runCrawl({
    ...crawler, fetchSection: () => crawler.fetchSection('1', '1'),
  }, { jurisdiction });
  expect(repaired.phase).toBe('done');
  expect(store.getSectionCoverage(jurisdiction.id)).toEqual({
    status: 'complete', expected: 2, stored: 2, missing: 0,
  });
});

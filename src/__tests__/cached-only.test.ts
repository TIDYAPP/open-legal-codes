import { afterEach, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../mcp-tools.js';
import { codeRoutes } from '../routes/code.js';
import { store } from '../store/index.js';
import { registryStore } from '../registry/store.js';
import { triggerAutoCrawl } from '../auto-crawl.js';

vi.mock('../auto-crawl.js', () => ({ triggerAutoCrawl: vi.fn() }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('skips automatic crawling only when cachedOnly is requested', async () => {
  vi.spyOn(store, 'getJurisdiction').mockReturnValue(undefined);
  vi.spyOn(registryStore, 'getById').mockReturnValue({ id: 'wa-example' } as ReturnType<typeof registryStore.getById>);
  const url = '/wa-example/code/title-1';
  const miss = await codeRoutes.request(url + '?cachedOnly=true');
  expect(miss.status).toBe(404);
  expect(miss.headers.get('cache-control')).toBe('no-store');
  expect(await miss.json()).toMatchObject({ error: { code: 'NOT_CACHED' } });
  expect(triggerAutoCrawl).not.toHaveBeenCalled();
  expect((await codeRoutes.request(url)).status).toBe(202);
  expect(triggerAutoCrawl).toHaveBeenCalledOnce();
});

it('returns stored HTML and reports missing sections on the multi-code route', async () => {
  vi.spyOn(store, 'getJurisdiction').mockReturnValue({
    id: 'wa-example', name: 'Example', type: 'city', state: 'WA', parentId: null, fips: null,
    publisher: { name: 'municode', sourceId: '1', url: 'https://example.org' },
    lastCrawled: '', lastUpdated: '',
  });
  vi.spyOn(store, 'hasUsableToc').mockReturnValue(true);
  vi.spyOn(store, 'getCodeHtml').mockReturnValueOnce('<p>Example</p>').mockReturnValue(null);
  const url = '/wa-example/codes/zoning/code/title-1?format=html&cachedOnly=true';
  expect(await (await codeRoutes.request(url)).text()).toBe('<p>Example</p>');
  expect(await (await codeRoutes.request(url)).json()).toMatchObject({ error: { code: 'NOT_CACHED' } });
  expect(triggerAutoCrawl).not.toHaveBeenCalled();
});

it('signals a local miss over MCP only when requested', async () => {
  vi.spyOn(store, 'getJurisdiction').mockReturnValue(undefined);
  const server = createMcpServer(store);
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  try {
    const args = { jurisdiction: 'wa-example', path: 'title-1' };
    const result = await client.callTool({ name: 'get_code_text', arguments: { ...args, cachedOnly: true } });
    expect(result.isError).toBe(true);
    expect(result.content).toMatchObject([{ text: expect.stringContaining('NOT_CACHED') }]);
    expect((await client.callTool({ name: 'get_code_text', arguments: args })).isError).toBeFalsy();
  } finally {
    await client.close();
    await server.close();
  }
});

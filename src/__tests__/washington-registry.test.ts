import { beforeAll, describe, expect, it } from 'vitest';
import { RegistryStore } from '../registry/store.js';

describe('Washington publisher mappings in the shipped registry', () => {
  const store = new RegistryStore();
  beforeAll(() => store.initialize());

  it.each([
    ['lewis-county', 'wa-lewis-county', 'LE4740'],
    ['chehalis', 'wa-chehalis', 'CH4382'],
    ['cowlitz-county', 'wa-cowlitz-county', 'CO4712'],
    ['kelso', 'wa-kelso', 'KE4491'],
    ['longview', 'wa-longview', 'LO4519'],
    ['rock-island', 'wa-ecode360-ro4613', 'RO4613'],
    ['tacoma', 'wa-ecode360-ta6977', 'TA6977'],
  ])('resolves %s by both slug and registry ID', (slug, id, sourceId) => {
    const entry = store.getBySlug('WA', slug);
    expect(entry).toMatchObject({
      id, publisher: 'ecode360', sourceId, sourceUrl: `https://ecode360.com/${sourceId}`,
    });
    expect(store.getById(id)).toEqual(entry);
  });

  it('keeps the city and county of Kittitas distinct', () => {
    expect(store.getBySlug('WA', 'kittitas')).toMatchObject({ type: 'city', sourceId: 'KI4500' });
    expect(store.getBySlug('WA', 'kittitas-county')).toMatchObject({ type: 'county', sourceId: 'KI6857' });
  });
});

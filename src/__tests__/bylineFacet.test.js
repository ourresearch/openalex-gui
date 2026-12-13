// The byline filter in the field pickers: an author's name as printed on the paper (oxjob #3396).
import { describe, it, expect, vi } from 'vitest';

// filters.js pulls in the router, and with it every page and Nuxt's #app.
vi.mock('@/router', () => ({ default: {} }));

import { facetsByCategory, getFacetConfig, facetSearchText } from '@/facetConfigUtils';
import { fieldKeys, popularFieldKeys, fieldDisplayName, fieldSearchText } from '@/components/OqlPlayground/builderFieldMeta';

const KEY = 'raw_author_name.search';

describe('byline filter', () => {
  it('is offered by the Advanced field picker, under its OQL word', () => {
    expect(fieldKeys('works')).toContain(KEY);
    expect(fieldDisplayName('works', KEY)).toBe('Byline');
    expect(popularFieldKeys('works', fieldKeys('works'))).not.toContain(KEY);
  });

  it('is found by typing "author name"', () => {
    const found = (text) => fieldKeys('works').filter(k => fieldSearchText('works', k).includes(text));
    expect(found('author name')).toContain(KEY);
    expect(found('byline')).toEqual([KEY]);
    const inDialog = facetsByCategory('works', 'author name').flatMap(c => c.filterConfigs.map(f => f.key));
    expect(inDialog).toContain(KEY);
  });

  it('a field with no other words matches on its name alone', () => {
    const doi = getFacetConfig('works', 'doi');
    expect(facetSearchText(doi)).toBe(doi.displayName.toLowerCase());
  });
});

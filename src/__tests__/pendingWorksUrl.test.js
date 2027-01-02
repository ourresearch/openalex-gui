// The pending view fetches the works behind open curations by id; it must ask
// for every corpus, or an add of an expansion-corpus work never shows (#2974).
import { describe, it, expect, vi } from 'vitest';
import { worksByIdsUrl, entityWorksListParams } from '@/composables/useCurationDescriptor';

// What the site asks before the 9 Feb 2027 merge; after it: worksMerge.test.js (oxjob #1437).
vi.mock('@/mergedWorks.mjs', () => ({ WORKS_MERGED: false, WORKS_TOTAL_WORDS: '' }));

// The owner's own works list asks for every corpus so Remove reaches
// expansion-corpus works (#2976); other viewers keep the default list.
describe('entityWorksListParams', () => {
  const base = { filter: 'authorships.author.id:a5077214348', sort: 'cited_by_count:desc', perPage: 25, page: 2 };

  it('asks for all corpora for the owner', () => {
    expect(entityWorksListParams({ ...base, owner: true })).toEqual({
      filter: 'authorships.author.id:a5077214348', sort: 'cited_by_count:desc', 'per-page': 25, page: 2, corpus: 'all',
    });
  });
  it('sends no corpus key for anyone else (URLSearchParams would write "undefined")', () => {
    expect('corpus' in entityWorksListParams({ ...base, owner: false })).toBe(false);
  });
});

describe('worksByIdsUrl', () => {
  const url = worksByIdsUrl('https://api.openalex.org', ['W1', 'W2', 'W3']);

  it('asks for expansion-corpus works too', () => {
    expect(url).toContain('include_xpac=true');
  });
  it('ORs the ids in one filter, 50 per page', () => {
    expect(url).toBe('https://api.openalex.org/works?filter=ids.openalex:W1|W2|W3&include_xpac=true&per_page=50');
  });
});

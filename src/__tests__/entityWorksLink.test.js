import { describe, it, expect, vi } from 'vitest';

// filters.js pulls in the store and router at import time; the link builder needs neither.
vi.mock('@/store', () => ({ default: {} }));
vi.mock('@/router', () => ({ default: {} }));
vi.mock('../store', () => ({ default: {} }));
vi.mock('../router', () => ({ default: {} }));
// What the site asks before the 9 Feb 2027 merge; after it: worksMerge.test.js (oxjob #1437).
vi.mock('@/mergedWorks.mjs', () => ({ WORKS_MERGED: false, WORKS_TOTAL_WORDS: '' }));

import filters from '@/filters';

// oxjob #106: a source's works_count counts the works whose primary location is the
// source, repositories included. EUR Research Repository showed 81,500 and its link
// opened the any-location list of 221,860.
describe('entityWorksLink', () => {
  it("opens a source's primary-location works, repositories included", () => {
    const link = filters.entityWorksLink('https://openalex.org/S4306401266');
    expect(link.name).toBe('Serp');
    expect(link.query.filter).toBe('primary_location.source.id:s4306401266');
    // works_count counts every corpus, so the list does too.
    expect(link.query.include_xpac).toBe('true');
  });

  it('takes an explicit filter key (institutions: the institution itself, #1823)', () => {
    const link = filters.entityWorksLink('https://openalex.org/I141945490', 'authorships.institutions.id');
    expect(link.query.filter).toBe('authorships.institutions.id:i141945490');
  });

  // oxjob #3453: an institution's counts are its default searches' own, so their links send no corpus.
  it('opens the default search when asked (allCorpora: false)', () => {
    const link = filters.entityWorksLink('https://openalex.org/I1294671590', 'authorships.institutions.lineage', { allCorpora: false });
    expect(link.query).toEqual({ filter: 'authorships.institutions.lineage:i1294671590' });
  });

  it('returns nothing without an id', () => {
    expect(filters.entityWorksLink(undefined)).toBeUndefined();
  });
});

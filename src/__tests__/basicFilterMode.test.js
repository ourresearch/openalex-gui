import { describe, it, expect } from 'vitest';
import { basicCanRepresent, facetTypeToChipType } from '../components/Filter/basicFilterMode';
import { filtersFromUrlStr } from '../filterConfigs';

// #353 round 4: the basic (chip) view must be offered ONLY when it can faithfully
// represent the whole query. basicCanRepresent is the predicate that gates it;
// when false the SERP forces advanced mode and disables the Basic toggle.
const can = (filterStr) => basicCanRepresent('works', filtersFromUrlStr('works', filterStr));

describe('basicCanRepresent — when basic mode can faithfully show the query', () => {
  it('true for an empty query', () => {
    expect(can(undefined)).toBe(true);
    expect(can('')).toBe(true);
  });

  it('true for a single chip-able entity filter', () => {
    expect(can('authorships.institutions.lineage:i27837315')).toBe(true);
  });

  it('true for one field with a pipe-OR list (one chip, multiple values)', () => {
    expect(can('authorships.institutions.lineage:i27837315|i136199984')).toBe(true);
  });

  it('true for several DIFFERENT chip-able fields (year + boolean + entity)', () => {
    expect(can('publication_year:2020,open_access.is_oa:true,type:article')).toBe(true);
  });

  it('true for a negated BOOLEAN (the boolean chip shows a NOT state)', () => {
    expect(can('open_access.is_oa:!true')).toBe(true);
    expect(can('open_access.is_oa:false')).toBe(true);
  });

  // --- the cases that force advanced + disable basic ---

  it('FALSE for the same field in multiple AND clauses (the B9 AND→OR trap)', () => {
    expect(can('authorships.institutions.lineage:i27837315,authorships.institutions.lineage:i136199984')).toBe(false);
  });

  it('FALSE for a field with no chip in the basic view (a .search filter)', () => {
    expect(can('title.search:machine learning')).toBe(false);
  });

  it('FALSE for a negated ENTITY filter (chips can only render it as positive)', () => {
    expect(can('authorships.institutions.lineage:!i27837315')).toBe(false);
  });

  it('FALSE when one bad clause rides along with otherwise-fine clauses', () => {
    expect(can('publication_year:2020,title.search:foo')).toBe(false);
  });
});

describe('facetTypeToChipType', () => {
  it('returns null for an unmapped/missing facet config', () => {
    expect(facetTypeToChipType(null)).toBe(null);
    expect(facetTypeToChipType({ type: 'search' })).toBe(null);
  });
  it('maps selectEntity/boolean/range/year', () => {
    expect(facetTypeToChipType({ type: 'selectEntity' })).toBe('entity');
    expect(facetTypeToChipType({ type: 'boolean' })).toBe('boolean');
    expect(facetTypeToChipType({ type: 'range', key: 'publication_year' })).toBe('year');
    expect(facetTypeToChipType({ type: 'range', key: 'cited_by_count' })).toBe('range');
  });
});

// oxjob #594 (ticket 22523): an author's Institution chip includes the institution's child
// organizations (its labs and institutes), like works' Institution chip.
describe('authors Institution chip uses lineage', () => {
  const canAuthors = (filterStr) => basicCanRepresent('authors', filtersFromUrlStr('authors', filterStr));

  it('the chip is last_known_institutions.lineage', async () => {
    const { defaultChipsByEntity } = await import('../components/Filter/basicFilterMode');
    expect(defaultChipsByEntity.authors[0].key).toBe('last_known_institutions.lineage');
    expect(canAuthors('last_known_institutions.lineage:i90183372')).toBe(true);
  });

  it('both the lineage and the exact facet are filters on authors', async () => {
    const { facetConfigs } = await import('../facetConfigs');
    const byKey = Object.fromEntries(facetConfigs('authors').map((c) => [c.key, c]));
    expect(byKey['last_known_institutions.lineage'].actions).toContain('filter');
    expect(byKey['last_known_institutions.id'].actions).toContain('filter');
  });
});

// oxjob #2726 (Jason and Kyle, 27 Dec 2026): read off the author's papers, so never plain "institution".
describe('authors say "last known institution" wherever the site shows the one we infer', () => {
  it('the filter chips, the default column and the profile row', async () => {
    const { defaultChipsByEntity } = await import('../components/Filter/basicFilterMode');
    expect(defaultChipsByEntity.authors.map((c) => c.label)).toEqual(['Last known institution', 'Last known country']);
    const { resolveColumn } = await import('../components/Results/Table/columnConfig');
    const { facetConfigs } = await import('../facetConfigs');
    expect(resolveColumn('authors', 'last_known_institutions.id').label).toBe('last known institution');
    const exact = facetConfigs('authors').find((c) => c.key === 'last_known_institutions.id');
    expect(exact.displayNameOnEntityPage).toBe('last known institution');
    expect(exact.noteOnEntityPage).toContain('Not necessarily where they work now');
    expect(exact.displayName).toBe('exact last known institution');
  });

  it('no last_known_institutions facet has a name without "last known"', async () => {
    const { facetConfigs } = await import('../facetConfigs');
    const named = facetConfigs('authors').filter((c) => c.key.startsWith('last_known_institutions'));
    expect(named.length).toBeGreaterThan(5);
    expect(named.filter((c) => !/last known/i.test(c.displayName)).map((c) => c.key)).toEqual([]);
  });
});

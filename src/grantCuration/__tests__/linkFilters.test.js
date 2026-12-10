import { describe, it, expect } from 'vitest';
import {
  filterSuggestions, filterOptions, funderOf, grantOf, levelOf, activeFilterCount, withCount,
  FLAG_LEVELS, MISSING_LEVELS, EMPTY_FILTERS,
} from '@/grantCuration/linkFilters';

const fund = (id, name, strong) => ({ kind: 'funder', id, name, strong });
const grant = (id, name, funderId, funderName, strong) => ({ kind: 'award', id, name, funderId, funderName, strong });

const LIST = [
  fund('F1', 'Science Council', true),
  fund('F2', 'Lakeside Foundation', false),
  grant('G1', 'RGPIN-1', 'F1', 'Science Council', true),
  grant('G2', 'RGPIN-2', 'F1', 'Science Council', false),
  grant('G2', 'RGPIN-2', 'F1', 'Science Council', false), // the same grant on a second work
  grant('G3', 'LF-9', undefined, 'Lakeside Foundation', true), // funder known by name only
  { kind: 'unmatched', id: '', name: 'Some Trust', strong: true },
];

describe('link check filters (oxjob #3033)', () => {
  it('reads the funder, grant and likelihood of a suggestion', () => {
    expect(funderOf(LIST[0])).toEqual({ value: 'id:F1', title: 'Science Council' });
    expect(funderOf(LIST[2])).toEqual({ value: 'id:F1', title: 'Science Council' });
    expect(funderOf(LIST[5])).toEqual({ value: 'name:lakeside foundation', title: 'Lakeside Foundation' });
    expect(funderOf(LIST[6])).toEqual({ value: 'name:some trust', title: 'Some Trust' });
    expect(grantOf(LIST[0])).toBeNull();
    expect(grantOf(LIST[2])).toEqual({ value: 'G1', title: 'RGPIN-1' });
    expect(levelOf(LIST[0])).toBe('strong');
    expect(levelOf(LIST[1])).toBe('check');
  });

  it('returns everything with no filters', () => {
    expect(filterSuggestions(LIST)).toHaveLength(LIST.length);
    expect(filterSuggestions(LIST, EMPTY_FILTERS)).toHaveLength(LIST.length);
  });

  it('a funder filter keeps the funder and its grants', () => {
    const out = filterSuggestions(LIST, { ...EMPTY_FILTERS, funder: 'id:F1' });
    expect(out.map((s) => s.id)).toEqual(['F1', 'G1', 'G2', 'G2']);
  });

  it('joins a grant whose funder is known only by name to the funder record of that name', () => {
    const out = filterSuggestions(LIST, { ...EMPTY_FILTERS, funder: 'id:F2' });
    expect(out.map((s) => s.id)).toEqual(['F2', 'G3']);
  });

  it('a grant filter keeps that grant only; filters combine', () => {
    expect(filterSuggestions(LIST, { ...EMPTY_FILTERS, grant: 'G2' })).toHaveLength(2);
    expect(filterSuggestions(LIST, { funder: 'id:F1', grant: null, level: 'strong' }).map((s) => s.id)).toEqual(['F1', 'G1']);
    expect(filterSuggestions(LIST, { funder: 'id:F2', grant: 'G1', level: null })).toEqual([]);
  });

  it('counts each option over what the other filters leave', () => {
    const all = filterOptions(LIST, EMPTY_FILTERS, FLAG_LEVELS);
    expect(all.funders).toEqual([
      { value: 'id:F1', title: 'Science Council', count: 4 },
      { value: 'id:F2', title: 'Lakeside Foundation', count: 2 },
      { value: 'name:some trust', title: 'Some Trust', count: 1 },
    ]);
    expect(all.grants).toEqual([
      { value: 'G2', title: 'RGPIN-2', count: 2 },
      { value: 'G3', title: 'LF-9', count: 1 },
      { value: 'G1', title: 'RGPIN-1', count: 1 },
    ]);
    expect(all.levels).toEqual([
      { value: 'strong', title: 'Likely wrong', count: 4 },
      { value: 'check', title: 'Worth a check', count: 3 },
    ]);

    const f1 = filterOptions(LIST, { ...EMPTY_FILTERS, funder: 'id:F1' }, MISSING_LEVELS);
    expect(f1.grants.map((g) => g.value)).toEqual(['G2', 'G1']);
    expect(f1.levels).toEqual([
      { value: 'strong', title: 'Strong match', count: 2 },
      { value: 'check', title: 'Possible', count: 2 },
    ]);
    // The funder list isn't narrowed by the funder filter itself.
    expect(f1.funders).toHaveLength(3);

    const strong = filterOptions(LIST, { ...EMPTY_FILTERS, level: 'strong' });
    expect(strong.funders.map((f) => [f.value, f.count])).toEqual([['id:F1', 2], ['id:F2', 1], ['name:some trust', 1]]);
  });

  it('keeps a picked option listed at zero so it can be cleared', () => {
    const o = filterOptions(LIST, { funder: 'id:F2', grant: 'G1', level: null });
    expect(o.grants.find((g) => g.value === 'G1')).toEqual({ value: 'G1', title: 'RGPIN-1', count: 0 });
  });

  it('labels and counts active filters', () => {
    expect(withCount({ title: 'Likely wrong', count: 3 })).toBe('Likely wrong (3)');
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount({ funder: 'id:F1', grant: null, level: 'check' })).toBe(2);
  });
});

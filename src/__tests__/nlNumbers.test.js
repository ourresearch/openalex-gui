import { describe, it, expect } from 'vitest';
import { stripBase, stripOqos, stripNoun, readPart, STRIP_PARTS } from '@/components/NlSearch/nlNumbers';

const kelp = { get_rows: 'works', filter_rows: [{ column_id: 'title_abstract_keywords.search', value: 'kelp', operator: 'has' }, { column_id: 'is_traditional', value: true }], sort_by: [{ column_id: 'cited_by_count', direction: 'desc' }] };
const list = (oqo, meta = {}) => ({ meta: { count: 14051, x_query: { oqo }, ...meta }, results: [] });

describe('numbers strip (oxjob #3093)', () => {
  it('takes a plain works list, without its order', () => {
    const base = stripBase(list(kelp));
    expect(base.sort_by).toBeUndefined();
    expect(base.filter_rows).toHaveLength(2);
  });
  it('leaves out tables, other things, samples, estimates and single works', () => {
    expect(stripBase(list({ ...kelp, group_by: [{ column_id: 'publication_year' }] }))).toBeNull();
    expect(stripBase(list({ ...kelp, get_rows: 'authors' }))).toBeNull();
    expect(stripBase(list({ ...kelp, sample: 25 }))).toBeNull();
    expect(stripBase(list(kelp, { estimate: { message: 'about' } }))).toBeNull();
    expect(stripBase(list(kelp, { count: 1 }))).toBeNull();
    expect(stripBase({ meta: { count: 5 } })).toBeNull();
  });
  it('asks three tables of the same works', () => {
    const q = stripOqos(stripBase(list(kelp)));
    expect(Object.keys(q)).toEqual(STRIP_PARTS);
    expect(q.totals.calculate).toEqual([{ measure: 'count' }, { measure: 'sum', column_id: 'cited_by_count' }]);
    expect(q.authors.group_by).toEqual([{ column_id: 'authorships.author.id' }]);
    expect(q.institutions.group_by).toEqual([{ column_id: 'authorships.institutions.lineage' }]);
    for (const p of STRIP_PARTS) expect(q[p].filter_rows).toEqual(kelp.filter_rows);
  });
  it('says papers only for traditional scholarly works', () => {
    expect(stripNoun(stripBase(list(kelp)), 2)).toBe('papers');
    expect(stripNoun({ get_rows: 'works', filter_rows: [] }, 2)).toBe('works');
    expect(stripNoun({ get_rows: 'works', filter_rows: [] }, 1)).toBe('work');
  });
  it('reads totals from the summary and people from the number of groups, linking the named query', () => {
    const t = readPart('totals', { meta: { count: 14051, x_query: { oql: 'get ... (I1) ...', x_new_oql: 'get ... [A](I1) ...' } }, summary: { all: { count: 14051, sum_cited_by_count: 405449 } } });
    expect(t).toMatchObject({ works: 14051, citations: 405449, oql: 'get ... [A](I1) ...', approx: false });
    expect(readPart('authors', { meta: { groups_count: 26280, approximate: true, x_query: { oql: 'q' } } })).toMatchObject({ value: 26280, oql: 'q', approx: true });
  });
});

// The numbers strip above a works list (oxjob #3093 part 3, Jason 8 Dec: "this many papers, this many citations,
// this many institutions, this many authors"). An analytics answer that reads only the records' metadata, never the
// papers. Three tables on the list's own set of works, no model call, each ~0.2-5 s:
//   totals:       by year, count and sum of citations (summary.all holds both; the table is the trend behind them)
//   authors:      by author, count (meta.groups_count is the number of distinct authors)
//   institutions: by institution, count (the same, for institutions)
// Each number links to its own table, the query the API echoes back for it.

const SPLITS = {
  totals: { group_by: [{ column_id: 'publication_year' }], calculate: [{ measure: 'count' }, { measure: 'sum', column_id: 'cited_by_count' }] },
  authors: { group_by: [{ column_id: 'authorships.author.id' }], calculate: [{ measure: 'count' }] },
  institutions: { group_by: [{ column_id: 'authorships.institutions.lineage' }], calculate: [{ measure: 'count' }] },
};
export const STRIP_PARTS = Object.keys(SPLITS);

/** The list's own set of works as an OQO with no order, or null when no strip belongs above it: not a plain list of
 * works (a table, a calculation, another entity), a random sample, or a count estimated from a sample. */
export function stripBase(resultsObject) {
  const meta = resultsObject?.meta;
  const oqo = meta?.x_query?.oqo;
  if (!oqo || oqo.get_rows !== 'works' || meta.estimate) return null;
  if (oqo.group_by?.length || oqo.calculate?.length || oqo.sample != null) return null;
  if (!(meta.count >= 2)) return null;
  const base = { ...oqo };
  delete base.sort_by;
  delete base.seed;
  return base;
}

/** The three OQOs, keyed by part. */
export function stripOqos(base) {
  if (!base) return null;
  return Object.fromEntries(STRIP_PARTS.map((k) => [k, { ...base, ...SPLITS[k] }]));
}

/** "papers" when the set keeps only traditional scholarly works (what OpenAlex calls papers), else "works". */
export function stripNoun(base, n) {
  const papers = (base?.filter_rows || []).some((f) => f?.column_id === 'is_traditional' && (f.value === true || f.value === 'true') && !f.negated);
  const one = n === 1;
  return papers ? (one ? 'paper' : 'papers') : (one ? 'work' : 'works');
}

/** One part's number from its response: the works and citations from the summary row, people and places from the
 * number of groups. `approx` when the API says the number is rounded or estimated. */
export function readPart(part, data) {
  const meta = data?.meta || {};
  const all = data?.summary?.all || {};
  const oql = meta.x_query?.x_new_oql || meta.x_query?.oql || null;   // the new form keeps entity names
  const approx = !!(meta.approximate || meta.estimate);
  if (part === 'totals') {
    return { works: all.count ?? meta.count ?? null, citations: all.sum_cited_by_count ?? null, oql, approx };
  }
  return { value: meta.groups_count ?? null, oql, approx };
}

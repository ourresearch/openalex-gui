// oxjob #3453: an institution page's works counts are the counts of the default searches they open.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';

const apiGet = vi.fn();
vi.mock('@/api', () => ({ api: { get: (...args) => apiGet(...args) } }));
vi.mock('@/store', () => ({ default: {} }));
vi.mock('@/router', () => ({ default: {} }));

const {
  DIRECT, LINEAGE, institutionCountRows, institutionWorksFilter, useInstitutionWorksCounts, fetchWorksCount,
} = await import('@/institutionWorksCounts');

const CNRS = {
  id: 'https://openalex.org/I1294671590',
  works_count: 1609671,
  works_count_with_children: 3088428,
  works_count_with_children_and_predecessors: 3101860,
};
const INRAE = {
  id: 'https://openalex.org/I4210088668',
  works_count: 248391,
  works_count_with_children: 582500,
  works_count_with_children_and_predecessors: 612209,
};
const f = (key, data) => `${key}:${data.id.split('/').pop().toLowerCase()}`;

// A promise the test settles by hand, keyed by the filter asked for.
let answers;
const answer = (filter, count) => (count === null
  ? answers.get(filter).reject(new Error('429'))
  : answers.get(filter).resolve({ meta: { count } }));
const settle = async () => { await new Promise((r) => setTimeout(r, 0)); await nextTick(); };
beforeEach(() => {
  answers = new Map();
  apiGet.mockReset();
  apiGet.mockImplementation((path, { filter }) => new Promise((resolve, reject) => answers.set(filter, { resolve, reject })));
});
// Settle whatever a test left asking, so no request stays in flight into the next test.
afterEach(async () => {
  for (const filter of answers.keys()) answer(filter, null);
  await settle();
});

// The composable as the browser runs it: onClient starts at once, as onMounted would.
const run = (data, listCount = null) => {
  const dataRef = ref(data);
  const list = listCount === null ? null : ref(listCount);
  const scope = effectScope();
  const counts = scope.run(() => useInstitutionWorksCounts(dataRef, list, { onClient: (fn) => fn() }));
  return { counts, dataRef, list, stop: () => scope.stop() };
};

describe('which count rows show, and the search each opens', () => {
  it('predecessors add works (CNRS): the institution and the lineage filter; children alone has no list', () => {
    expect(institutionCountRows(CNRS)).toEqual({
      works_count: DIRECT,
      works_count_with_children: null,
      works_count_with_children_and_predecessors: LINEAGE,
    });
  });

  it('children only: the lineage filter under the "with child institutions" label', () => {
    const uni = { works_count: 900, works_count_with_children: 1000, works_count_with_children_and_predecessors: 1000 };
    expect(institutionCountRows(uni)).toEqual({
      works_count: DIRECT,
      works_count_with_children: LINEAGE,
      works_count_with_children_and_predecessors: null,
    });
  });

  it('predecessors but no children: the lineage row under the predecessors label', () => {
    const merged = { works_count: 900, works_count_with_children: 900, works_count_with_children_and_predecessors: 1200 };
    expect(institutionCountRows(merged).works_count_with_children).toBeNull();
    expect(institutionCountRows(merged).works_count_with_children_and_predecessors).toBe(LINEAGE);
  });

  it("nothing wider (NIFS): one row, counted by the lineage search the page's list already ran", () => {
    const nifs = { works_count: 11425, works_count_with_children: 11425, works_count_with_children_and_predecessors: 11425 };
    expect(institutionCountRows(nifs)).toEqual({
      works_count: LINEAGE,
      works_count_with_children: null,
      works_count_with_children_and_predecessors: null,
    });
  });

  it('builds the filter string from the id', () => {
    expect(institutionWorksFilter(CNRS.id, LINEAGE)).toBe(`${LINEAGE}:i1294671590`);
    expect(institutionWorksFilter(CNRS.id, null)).toBeNull();
  });
});

describe('fetchWorksCount', () => {
  it('asks the default search for its count alone, once while a request is in flight', async () => {
    const a = fetchWorksCount(`${DIRECT}:i1`);
    const b = fetchWorksCount(`${DIRECT}:i1`);
    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet).toHaveBeenCalledWith('works', { filter: `${DIRECT}:i1`, 'per-page': 1, select: 'id' });
    answer(`${DIRECT}:i1`, 1547548);
    expect(await a).toBe(1547548);
    expect(await b).toBe(1547548);
  });

  it('a failure gives null, and the next ask tries again', async () => {
    const first = fetchWorksCount(`${DIRECT}:i2`);
    answer(`${DIRECT}:i2`, null);
    expect(await first).toBeNull();
    fetchWorksCount(`${DIRECT}:i2`);
    expect(apiGet).toHaveBeenCalledTimes(2);
  });
});

describe('useInstitutionWorksCounts in the browser', () => {
  it("record page: the lineage row reads the page's list; only the institution's own count is asked", async () => {
    const { counts, stop } = run(CNRS, { filter: `${LINEAGE}:I1294671590`, count: 2860272, pending: false });
    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet.mock.calls[0][1].filter).toBe(f(DIRECT, CNRS));
    expect(counts.value.works_count).toEqual({ filterKey: DIRECT, count: null });
    expect(counts.value.works_count_with_children_and_predecessors).toEqual({ filterKey: LINEAGE, count: 2860272 });
    expect(counts.value.works_count_with_children).toBeNull();
    answer(f(DIRECT, CNRS), 1547548);
    await settle();
    expect(counts.value.works_count).toEqual({ filterKey: DIRECT, count: 1547548 });
    stop();
  });

  it('waits while the list is on its way, and asks for itself if the list fails', async () => {
    const { counts, list, stop } = run(CNRS, { filter: f(LINEAGE, CNRS), count: null, pending: true });
    expect(apiGet).toHaveBeenCalledTimes(1);  // the institution's own count only
    expect(counts.value.works_count_with_children_and_predecessors.count).toBeNull();
    list.value = { filter: f(LINEAGE, CNRS), count: null, pending: false };
    await settle();
    expect(apiGet.mock.calls.map((c) => c[1].filter)).toContain(f(LINEAGE, CNRS));
    answer(f(LINEAGE, CNRS), 2860272);
    await settle();
    expect(counts.value.works_count_with_children_and_predecessors.count).toBe(2860272);
    stop();
  });

  it('the drawer (no list): asks both, at once', async () => {
    const { counts, stop } = run(CNRS);
    expect(apiGet.mock.calls.map((c) => c[1].filter).sort()).toEqual([f(DIRECT, CNRS), f(LINEAGE, CNRS)].sort());
    answer(f(LINEAGE, CNRS), 2860272);
    answer(f(DIRECT, CNRS), 1547548);
    await settle();
    expect(counts.value.works_count.count).toBe(1547548);
    expect(counts.value.works_count_with_children_and_predecessors.count).toBe(2860272);
    stop();
  });

  it("a failed count hides its row; the list's count, when it comes, still shows", async () => {
    const { counts, list, stop } = run(CNRS, { filter: f(LINEAGE, CNRS), count: null, pending: false });
    answer(f(DIRECT, CNRS), null);
    answer(f(LINEAGE, CNRS), null);
    await settle();
    expect(counts.value.works_count).toBeNull();
    expect(counts.value.works_count_with_children_and_predecessors).toBeNull();
    list.value = { filter: f(LINEAGE, CNRS), count: 2860272, pending: false };
    await settle();
    expect(counts.value.works_count_with_children_and_predecessors.count).toBe(2860272);
    stop();
  });

  it("moving to another institution: the first one's late answer is dropped", async () => {
    const { counts, dataRef, stop } = run(CNRS);
    dataRef.value = INRAE;
    await settle();
    answer(f(DIRECT, INRAE), 239210);
    answer(f(LINEAGE, INRAE), 570007);
    await settle();
    answer(f(DIRECT, CNRS), 1547548);
    answer(f(LINEAGE, CNRS), 2860272);
    await settle();
    expect(counts.value.works_count.count).toBe(239210);
    expect(counts.value.works_count_with_children_and_predecessors.count).toBe(570007);
    stop();
  });

  it('when the lineage search finds no more than the institution alone, one row says it', async () => {
    const uni = { id: 'https://openalex.org/I9', works_count: 900, works_count_with_children: 1000, works_count_with_children_and_predecessors: 1000 };
    const { counts, stop } = run(uni);
    answer(f(DIRECT, uni), 880);
    answer(f(LINEAGE, uni), 880);
    await settle();
    expect(counts.value.works_count.count).toBe(880);
    expect(counts.value.works_count_with_children).toBeNull();
    stop();
  });

  it('an institution with nothing wider asks nothing: its one row reads the list', () => {
    const nifs = { id: 'https://openalex.org/I4210108322', works_count: 11425, works_count_with_children: 11425, works_count_with_children_and_predecessors: 11425 };
    const { counts, stop } = run(nifs, { filter: f(LINEAGE, nifs), count: 11360, pending: false });
    expect(apiGet).not.toHaveBeenCalled();
    expect(counts.value.works_count).toEqual({ filterKey: LINEAGE, count: 11360 });
    stop();
  });

  it('any other entity: nothing', () => {
    const { counts, stop } = run(null);
    expect(counts.value).toBeNull();
    expect(apiGet).not.toHaveBeenCalled();
    stop();
  });
});

// An institution page's works counts are the counts of the lists they open (oxjob #3453).
//
// The stored works_count fields count the expansion corpus and pulled works too, and trail the
// index by up to a day, so no works list gives their number: on 14 Dec 2026 CNRS's page said
// 3,097,723, its default search listed 2,859,099 and the count's link (include_xpac=true, which
// also lists pieces of other works) opened 3,267,423. So each count row shows the live count of
// the default search it links to, and links to that search.
//
// The rows: the institution itself (authorships.institutions.id), then the lineage filter
// (authorships.institutions.lineage), labelled "with child institutions" when the institutions it
// replaced add no works, else "with child and predecessor institutions". No filter lists the works
// of an institution and its children without its predecessors, so when predecessors add works that
// count is not shown: no list could match it. An institution with no child or predecessor works (most
// of them, and super systems, whose counts leave their members out) has the one row, and its
// search is the lineage filter: the same works, and the page's own list already counts them.
import { computed, onMounted, ref, watch } from 'vue';

import { api } from '@/api';
import { createSimpleFilter } from '@/filterConfigs';
import * as openalexId from '@/openalexId';
import { isServerRender } from '@/utils/env';

export const DIRECT = 'authorships.institutions.id';
export const LINEAGE = 'authorships.institutions.lineage';
export const INSTITUTION_COUNT_KEYS = ['works_count', 'works_count_with_children', 'works_count_with_children_and_predecessors'];

// Which count rows show, and the works filter each opens: {rowKey: filterKey or null}.
// shortcut: the stored counts decide which relations add works and so the lineage row's label;
// they count the expansion corpus too, so a child with only expansion works still counts as adding
// works here (the lineage row then hides once both live counts are in and equal; see below).
export function institutionCountRows(data) {
  const direct = data?.works_count ?? 0;
  const withChildren = data?.works_count_with_children ?? direct;
  const widest = data?.works_count_with_children_and_predecessors ?? withChildren;
  const predecessorsAdd = widest > withChildren;
  return {
    works_count: widest > direct ? DIRECT : LINEAGE,
    works_count_with_children: withChildren > direct && !predecessorsAdd ? LINEAGE : null,
    works_count_with_children_and_predecessors: predecessorsAdd ? LINEAGE : null,
  };
}

// The filter string ("authorships.institutions.id:i33213144") for an institution and a works filter key.
export function institutionWorksFilter(id, worksFilterKey) {
  if (!id || !worksFilterKey) return null;
  return createSimpleFilter('works', worksFilterKey, openalexId.getShortId(id)).asStr;
}

export const sameFilter = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// The default search's count for a filter string, or null when the request fails. Requests in
// flight are shared; once settled the entry goes, so a failure is asked again on the next visit
// and a success comes from api.js's response cache, as every list on the site does.
const inFlight = new Map();
export function fetchWorksCount(filter) {
  if (isServerRender) return Promise.resolve(null);  // a module-level Map on the server is every visitor's
  if (!inFlight.has(filter)) {
    const request = api.get('works', { filter, 'per-page': 1, select: 'id' })
      .then((resp) => (Number.isFinite(resp?.meta?.count) ? resp.meta.count : null))
      .catch(() => null)
      .finally(() => inFlight.delete(filter));
    inFlight.set(filter, request);
  }
  return inFlight.get(filter);
}

// The live counts for an institution's count rows: a computed {rowKey: {filterKey, count} or null}.
// null hides the row; count is null until known.
//   dataRef: the institution record (null for any other entity).
//   listCount: optional ref of the page's works list, {filter, count, pending}. Its search is the
//     lineage filter, already fetched and in the server render, so that row reads it instead of asking
//     again, and waits while it is pending. When the list failed (no count, not pending) the row asks.
//   onClient: when to start asking; onMounted, so the server render never calls the API (api.js, #1689).
export function useInstitutionWorksCounts(dataRef, listCount = null, { onClient = onMounted } = {}) {
  const rows = computed(() => (dataRef.value ? institutionCountRows(dataRef.value) : null));
  const filterFor = (filterKey) => institutionWorksFilter(dataRef.value?.id, filterKey);
  // The filters the shown rows need, each once.
  const neededFilters = computed(() => {
    if (!rows.value) return [];
    return [...new Set(Object.values(rows.value).filter(Boolean))].map(filterFor).filter(Boolean);
  });
  const supplied = (filter) => {
    const list = listCount?.value;
    if (!list || !sameFilter(list.filter, filter)) return null;
    return Number.isFinite(list.count) || list.pending ? list : null;
  };

  // {filter: count (number), 'pending', or 'failed'}, for the filters this institution asked about.
  const fetched = ref({});
  function load() {
    const id = dataRef.value?.id;
    for (const filter of neededFilters.value) {
      if (supplied(filter) || filter in fetched.value) continue;
      fetched.value = { ...fetched.value, [filter]: 'pending' };
      fetchWorksCount(filter).then((count) => {
        // Moved on to another institution meanwhile: this answer is not its.
        if (dataRef.value?.id !== id || fetched.value[filter] !== 'pending') return;
        fetched.value = { ...fetched.value, [filter]: count === null ? 'failed' : count };
      });
    }
  }
  onClient(() => {
    // A new institution starts over (a failed count is asked again when its page is visited again).
    watch(() => dataRef.value?.id, () => { fetched.value = {}; });
    watch(() => [neededFilters.value, listCount?.value], load, { immediate: true });
  });

  const countFor = (filter) => {
    const list = supplied(filter);
    if (list) return Number.isFinite(list.count) ? list.count : null;
    const value = fetched.value[filter];
    if (value === 'failed') return 'failed';
    return Number.isFinite(value) ? value : null;
  };

  return computed(() => {
    if (!rows.value) return null;
    const directCount = countFor(filterFor(DIRECT));
    return Object.fromEntries(Object.entries(rows.value).map(([rowKey, filterKey]) => {
      const filter = filterFor(filterKey);
      if (!filter) return [rowKey, null];
      const count = countFor(filter);
      if (count === 'failed') return [rowKey, null];
      // The wider search finds no more than the institution's own: one row says it.
      if (rowKey !== 'works_count' && count !== null && count === directCount) return [rowKey, null];
      return [rowKey, { filterKey, count }];
    }));
  });
}

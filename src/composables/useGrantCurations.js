import { computed } from 'vue';
import { useStore } from 'vuex';
import { useFundingCurations } from '@/composables/useFundingCurations';
import { AWARDS_PROPERTY, shortWorkId, fullId } from '@/composables/fundingCurations';

// Grant reporting (oxjob #2653): a researcher adds or removes the works linked to one of their grants. Each click is one
// users-api curation {entity:'works', entity_id:W, property:'awards', action, value:G} (oxjob #2652); undo is a newer
// row with the opposite action.
export { AWARDS_PROPERTY };

export function useGrantCurations(awardShortId) {
  const store = useStore();
  const awardFullId = computed(() => fullId(awardShortId.value));
  // GET /curations?value=G: the person's own rows for this grant (staff see everyone's).
  const fc = useFundingCurations(AWARDS_PROPERTY, () =>
    awardShortId.value ? store.dispatch('user/fetchAuthorCurations', awardFullId.value) : []);

  const pendingFor = (workId) => fc.changeFor(workId, awardShortId.value);
  const isBusy = (workId) => fc.isBusy(workId, awardShortId.value);
  const mine = computed(() => fc.changes.value.filter((c) => c.value === awardShortId.value));
  const pendingAdds = computed(() => mine.value.filter((c) => c.action === 'add')
    .map((c) => ({ sid: c.work, action: c.action, curationId: c.curationId, work: c.extra })));
  const pendingRemoveCount = computed(() => mine.value.filter((c) => c.action === 'remove').length);

  return {
    reconcile: fc.reconcile,
    pendingFor,
    isBusy,
    pendingAdds,
    pendingRemoveCount,
    remove: (work) => fc.change(work.id, awardShortId.value, 'remove',
      { done: 'Removed from this grant. Applied in 1-2 days.' }),
    add: (work) => fc.change(work.id, awardShortId.value, 'add',
      { done: 'Added to this grant. Applied in 1-2 days.', extra: work }),
    // An undo asserts the opposite (#2652): canceling an add keeps the work off this grant from then on.
    undo: (workId) => fc.undo(workId, awardShortId.value, {
      done: { remove: 'Undone: it stays linked to this grant.', add: "Undone: it won't be linked to this grant." },
    }),
    shortWorkId,
  };
}

import { ref, computed } from 'vue';
import { useStore } from 'vuex';
import { isOpenCuration, latestCurationPerWork } from '@/composables/useCurationDescriptor';

// Grant reporting (oxjob #2653): a researcher adds or removes the works linked to one of their grants.
// Each click is one users-api curation {entity:'works', entity_id:W, property:'awards', action:'add'|'remove', value:G}
// (the property and its nightly apply step are oxjob #2652). Undo deletes the curation. Reuses the author-works
// curation store actions, which are generic over the payload.
export const AWARDS_PROPERTY = 'awards';

const shortWorkId = (id) => (String(id || '').match(/W\d+/i) || [''])[0].toUpperCase();
const fullId = (short) => `https://openalex.org/${short}`;

export function useGrantCurations(awardShortId) {
  const store = useStore();
  const pending = ref({}); // shortWorkId -> {action, curationId, work?}
  const busy = ref(new Set());

  const awardFullId = computed(() => fullId(awardShortId.value));

  async function reconcile() {
    if (!awardShortId.value) return;
    const all = await store.dispatch('user/fetchAuthorCurations', awardFullId.value);
    const mine = all.filter((c) => c.property === AWARDS_PROPERTY);
    const next = {};
    Object.values(latestCurationPerWork(mine, shortWorkId))
      .filter(isOpenCuration)
      .forEach((c) => {
        next[shortWorkId(c.entity_id)] = { action: c.action, curationId: c.id };
      });
    pending.value = next;
  }

  const pendingFor = (workId) => pending.value[shortWorkId(workId)] || null;
  const isBusy = (workId) => busy.value.has(shortWorkId(workId));
  const pendingAdds = computed(() =>
    Object.entries(pending.value).filter(([, p]) => p.action === 'add').map(([sid, p]) => ({ sid, ...p })));
  const pendingRemoveCount = computed(() =>
    Object.values(pending.value).filter((p) => p.action === 'remove').length);

  function setBusy(sid, on) {
    const next = new Set(busy.value);
    on ? next.add(sid) : next.delete(sid);
    busy.value = next;
  }

  async function submit(work, action) {
    const sid = shortWorkId(work.id);
    setBusy(sid, true);
    try {
      const { rows, skipped, errors } = await store.dispatch('user/submitAuthorCurations', {
        entity: 'works',
        entity_id: fullId(sid),
        property: AWARDS_PROPERTY,
        action,
        value: awardFullId.value,
      });
      if (errors.length) throw new Error(errors[0].error || "Couldn't save your change. Please try again.");
      if (!rows.length) {
        const reason = skipped[0]?.reason;
        store.commit('snackbar', reason ? `Nothing to change: ${reason}` : 'Nothing to change.');
        return;
      }
      pending.value = { ...pending.value, [sid]: { action, curationId: rows[0].id, work } };
      store.commit('snackbar', action === 'remove'
        ? 'Removed from this grant. Applied in 1-2 days.'
        : 'Added to this grant. Applied in 1-2 days.');
    } catch (e) {
      store.commit('snackbar', e.message || "Couldn't save your change. Please try again.");
    } finally {
      setBusy(sid, false);
    }
  }

  async function undo(workId) {
    const sid = shortWorkId(workId);
    const p = pending.value[sid];
    if (!p) return;
    setBusy(sid, true);
    try {
      await store.dispatch('user/deleteAuthorCuration', p.curationId);
      const next = { ...pending.value };
      delete next[sid];
      pending.value = next;
      store.commit('snackbar', p.action === 'remove' ? 'Removal canceled.' : 'Addition canceled.');
    } catch (e) {
      store.commit('snackbar', "Couldn't cancel. Please try again.");
    } finally {
      setBusy(sid, false);
    }
  }

  return {
    reconcile, pendingFor, isBusy, pendingAdds, pendingRemoveCount,
    remove: (work) => submit(work, 'remove'),
    add: (work) => submit(work, 'add'),
    undo,
    shortWorkId,
  };
}

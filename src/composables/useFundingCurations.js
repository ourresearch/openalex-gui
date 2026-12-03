import { ref, computed } from 'vue';
import { useStore } from 'vuex';
import { openChanges, slotKey, shortWorkId, shortValueId, fullId, opposite } from '@/composables/fundingCurations';

// Grant and funder edits on works (oxjob #2653) as users-api curations (contract: oxjob #2652). Tracks the signed-in
// person's changes still on their way, per (work, grant) or (work, funder) slot, and submits clicks and undos.
// `property` is 'awards' or 'funders'. `fetchRows` returns the person's rows (any properties; filtered here).
export function useFundingCurations(property, fetchRows) {
  const store = useStore();
  const open = ref({}); // slotKey -> {action, curationId, extra?}
  const busy = ref(new Set());

  async function reconcile() {
    let rows = [];
    try {
      rows = await fetchRows();
    } catch (e) {
      console.warn('funding curations: reconcile failed', e);
      return; // best effort; never block the page on it
    }
    const next = openChanges(rows, property);
    // Keep what the page attached (e.g. the work an add refers to).
    Object.keys(next).forEach((k) => { if (open.value[k]?.extra) next[k].extra = open.value[k].extra; });
    open.value = next;
  }

  const changeFor = (workId, valueId) => open.value[slotKey(workId, valueId)] || null;
  const isBusy = (workId, valueId) => busy.value.has(slotKey(workId, valueId));
  const changes = computed(() => Object.entries(open.value).map(([key, c]) => {
    const [work, value] = key.split('|');
    return { key, work, value, ...c };
  }));

  function setBusy(key, on) {
    const next = new Set(busy.value);
    if (on) next.add(key); else next.delete(key);
    busy.value = next;
  }

  async function post(workId, valueId, action) {
    const { rows, skipped, errors } = await store.dispatch('user/submitAuthorCurations', {
      entity: 'works',
      entity_id: fullId(shortWorkId(workId)),
      property,
      action,
      value: fullId(shortValueId(valueId)),
    });
    if (errors.length) throw new Error(errors[0].error || "Couldn't save your change. Please try again.");
    return { row: rows[0] || null, reason: skipped[0]?.reason };
  }

  // A click: add or remove. `messages` = {done, nothing?}; `extra` is kept with the open change for the page.
  async function change(workId, valueId, action, { done, extra } = {}) {
    const key = slotKey(workId, valueId);
    setBusy(key, true);
    try {
      const { row, reason } = await post(workId, valueId, action);
      if (!row) {
        store.commit('snackbar', reason ? `Nothing to change: ${reason}` : 'Nothing to change.');
        return false;
      }
      open.value = { ...open.value, [key]: { action, curationId: row.id, extra } };
      if (done) store.commit('snackbar', done);
      return true;
    } catch (e) {
      store.commit('snackbar', e.message || "Couldn't save your change. Please try again.");
      return false;
    } finally {
      setBusy(key, false);
    }
  }

  // Undo: a newer row with the opposite action (users-api answers 400 to a DELETE of these rows). It asserts the
  // opposite rather than restoring what the pipeline would show, so the messages say "undone", not "restored".
  // `done` = {remove: message, add: message}, keyed by the action being undone.
  async function undo(workId, valueId, { done } = {}) {
    const key = slotKey(workId, valueId);
    const c = open.value[key];
    if (!c) return false;
    setBusy(key, true);
    try {
      await post(workId, valueId, opposite(c.action));
      const next = { ...open.value };
      delete next[key];
      open.value = next;
      store.commit('snackbar', done?.[c.action] || (c.action === 'remove' ? 'Removal undone.' : 'Addition undone.'));
      return true;
    } catch (e) {
      store.commit('snackbar', "Couldn't cancel. Please try again.");
      return false;
    } finally {
      setBusy(key, false);
    }
  }

  return { reconcile, changeFor, isBusy, changes, change, undo };
}

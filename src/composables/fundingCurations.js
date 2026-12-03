// Grant and funder curations on works (oxjob #2653, write contract in oxjob #2652).
// One users-api row per click: {entity:'works', entity_id:W, property:'awards'|'funders', action:'add'|'remove', value:G|F}.
// The latest row per (work, value) wins. Undo is a newer row with the opposite action: users-api refuses DELETE on these
// rows, since a delete would shrink End 2 End's copy of the work fields.

export const AWARDS_PROPERTY = 'awards';
export const FUNDERS_PROPERTY = 'funders';

export const shortWorkId = (id) => (String(id || '').match(/W\d+/i) || [''])[0].toUpperCase();
export const shortValueId = (id) => (String(id || '').match(/[GF]\d+/i) || [''])[0].toUpperCase();
export const fullId = (short) => `https://openalex.org/${short}`;
export const opposite = (action) => (action === 'add' ? 'remove' : 'add');

// Rows not yet in the public API. An applied or refused row is already reflected there (or never will be).
const UNSETTLED = new Set(['pending', 'timed_out', 'superseded']);

// The change a person still has on its way for each (work, value) slot, from their rows. Walks each slot's rows
// oldest first: an applied row resets the slot to what the API serves; an unsettled row with the opposite action of
// the open change cancels it (an undo); any other unsettled row becomes the open change.
// Returns { 'W1|G2': {action, curationId} } for slots with a change on its way; a slot whose clicks cancel out is absent.
export function openChanges(rows, property) {
  const bySlot = {};
  (rows || [])
    .filter((r) => r && r.entity === 'works' && r.property === property)
    .forEach((r) => {
      const key = `${shortWorkId(r.entity_id)}|${shortValueId(r.value)}`;
      (bySlot[key] = bySlot[key] || []).push(r);
    });
  const out = {};
  Object.entries(bySlot).forEach(([key, list]) => {
    list.sort((a, b) => {
      const ca = a.created || '';
      const cb = b.created || '';
      if (ca !== cb) return ca < cb ? -1 : 1;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
    let open = null;
    list.forEach((r) => {
      if (!UNSETTLED.has(r.status)) open = null;
      else if (open && open.action !== r.action) open = null;
      else open = { action: r.action, curationId: r.id };
    });
    if (open) out[key] = open;
  });
  return out;
}

export const slotKey = (workId, valueId) => `${shortWorkId(workId)}|${shortValueId(valueId)}`;

// What a list of users-api curation rows means for the page (oxjob #3033), for every grant-curation property.
// The rule is the one #2652 set for works awards/funders (fundingCurations.openChanges): the latest row per slot
// wins; an applied row means the public API already shows it; an unsettled row with the opposite action of the open
// change cancels it (an undo).
//
// A slot is (entity, entity_id, property) for scalar properties and (entity, entity_id, property, value) for list
// properties (CONTRACT.md §0).

export const LIST_PROPERTIES = {
  works: ['awards', 'funders'],
  authors: ['awards', 'reported_awards', 'award_reviews'],
  funders: ['alternate_names', 'excluded_names', 'award_id_patterns', 'merge_into'],
  awards: [],
};

const UNSETTLED = new Set(['pending', 'timed_out', 'superseded']);

export const isListProperty = (entity, property) => (LIST_PROPERTIES[entity] || []).includes(property);

export function slotKey(row) {
  const base = `${row.entity}|${row.entity_id}|${row.property}`;
  return isListProperty(row.entity, row.property) ? `${base}|${row.value}` : base;
}

function byCreated(a, b) {
  const ca = a.created || '';
  const cb = b.created || '';
  if (ca !== cb) return ca < cb ? -1 : 1;
  return String(a.id) < String(b.id) ? -1 : 1;
}

// The open change per slot among `rows` (filtered by entity/property/entity_id when given):
// { slotKey: {action, value, row} }. A slot whose clicks cancel out, or whose latest row was applied, is absent.
export function openChangesBySlot(rows, { entity, property, entityId } = {}) {
  const bySlot = {};
  (rows || [])
    .filter((r) => r && (!entity || r.entity === entity) && (!property || r.property === property)
      && (!entityId || r.entity_id === entityId))
    .forEach((r) => {
      const k = slotKey(r);
      (bySlot[k] = bySlot[k] || []).push(r);
    });
  const out = {};
  Object.entries(bySlot).forEach(([k, list]) => {
    list.sort(byCreated);
    let open = null;
    list.forEach((r) => {
      if (!UNSETTLED.has(r.status)) open = null;
      else if (open && open.action !== r.action && r.action !== 'replace') open = null;
      else open = { action: r.action, value: r.value, row: r };
    });
    if (open) out[k] = open;
  });
  return out;
}

// Open changes as a list, newest first.
export function openChangeList(rows, filter) {
  return Object.values(openChangesBySlot(rows, filter)).sort((a, b) => byCreated(b.row, a.row));
}

// The newest row per slot, whatever its status (for "who changed it last", and review dates).
export function latestBySlot(rows, filter = {}) {
  const out = {};
  (rows || [])
    .filter((r) => r && (!filter.entity || r.entity === filter.entity) && (!filter.property || r.property === filter.property))
    .forEach((r) => {
      const k = slotKey(r);
      if (!out[k] || byCreated(out[k], r) < 0) out[k] = r;
    });
  return out;
}

// A reported award's value: users-api stores the JSON text the GUI sent (CONTRACT.md §3).
export function parseReportedAward(value) {
  if (value && typeof value === 'object') return value;
  try {
    const v = JSON.parse(value);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

// The text users-api stores (canonical JSON: sorted keys, no spaces, no empty title), so the same grant is always
// the same slot value.
export function reportedAwardValue({ funder, number, title }) {
  const v = { funder, number: String(number || '').trim() };
  const t = String(title || '').trim();
  if (t) v.title = t;
  return JSON.stringify(v);
}

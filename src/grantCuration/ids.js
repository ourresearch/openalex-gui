// OpenAlex id helpers for grant curation (oxjob #3033). users-api stores full URLs ("https://openalex.org/G123");
// the GUI routes and filters on short ids ("G123").
const OX = 'https://openalex.org/';

function pick(prefix, id) {
  const m = String(id || '').match(new RegExp(`${prefix}\\d+`, 'i'));
  return m ? m[0].toUpperCase() : '';
}

export const shortFunderId = (id) => pick('F', id);
export const shortAwardId = (id) => pick('G', id);
export const shortAuthorId = (id) => pick('A', id);
export const shortWorkId = (id) => pick('W', id);
export const shortInstitutionId = (id) => pick('I', id);
export const fullId = (short) => (short ? `${OX}${short}` : '');

// "F123, https://openalex.org/F456 f789" -> ['https://openalex.org/F123', ...]; anything else is dropped.
export function parseFunderIdList(text) {
  const out = [];
  (String(text || '').match(/F\d+/gi) || []).forEach((m) => {
    const full = fullId(m.toUpperCase());
    if (!out.includes(full)) out.push(full);
  });
  return out;
}

// Canonical funder ids as users-api stores them ("https://openalex.org/F123"), from any list of ids or URLs.
export function normalizeFunderIds(ids) {
  if (!Array.isArray(ids)) return [];
  return parseFunderIdList(ids.join(' '));
}

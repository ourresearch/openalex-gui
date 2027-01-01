// The institution question every new account answers once (oxjob #4031): its words, and the institution search.
import { api } from '@/api';

export const copy = {
  confirm: (name) => `Are you with ${name}?`,
  ask: 'Which institution are you with?',
  why: "We'll show this on your author profile.",
  yes: "Yes, that's right",
  no: 'No, choose another',
  searchLabel: 'Search for your university, institute or company',
  searchDown: "Search isn't working right now. Choose “My institution isn't listed” and type its name.",
  noMatch: "No match. Try the full name, or choose “My institution isn't listed”.",
  notListed: "My institution isn't listed",
  notListedLabel: 'Name of your institution',
  none: "I'm not affiliated with an institution",
  noneShort: 'Not affiliated',
  settingsWhy: "Only you and OpenAlex staff see this. It doesn't change your author profile.",
  back: 'Back to the list',
  save: 'Continue',
  tryAgain: "We couldn't save that. Please try once more.",
};

// Until 31 Dec 2026 the question said "Your answer isn't shown publicly" (oxjob #4381). Those answers stay private until
// the person says yes. The line is a day late, for pages opened before the change. users-api answered_at is UTC, no zone.
export const SHOWN_SINCE = Date.parse('2027-01-02T12:00:00Z');

// What settings says under the institution: an institution given since then goes on the profile, everything else stays private.
export function settingsNote(answer) {
  if (!answer) return copy.why;
  const at = answer.answered_at || '';
  const answered = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/.test(at) ? at : `${at}Z`);
  return answer.answer === 'institution' && answered >= SHOWN_SINCE ? copy.why : copy.settingsWhy;
}

// "https://openalex.org/I193662353" -> "I193662353"
export function shortInstitutionId(id) {
  const m = /(?:^|\/)(I\d+)$/i.exec(id || '');
  return m ? m[1].toUpperCase() : null;
}

function placeOf(r) {
  return r.hint || [r.geo?.city, r.geo?.country].filter(Boolean).join(', ');
}

// Autocomplete is quick and knows short names ("UBC"), but finds nothing for a name in another script ("東京大学");
// the full search does. So: autocomplete, topped up from the full search when it finds fewer than three.
export async function searchInstitutions(text, get = api.getUrl) {
  const q = (text || '').trim();
  if (q.length < 2) return [];
  const term = encodeURIComponent(q);
  let answered = false;
  const results = async (path) => {
    try {
      const rows = (await get(path))?.results || [];
      answered = true;
      return rows;
    } catch {
      return [];
    }
  };
  let rows = await results(`/autocomplete/institutions?q=${term}`);
  if (rows.length < 3) {
    rows = rows.concat(await results(`/institutions?search=${term}&per-page=8&select=id,display_name,geo`));
  }
  if (!answered) throw new Error('institution search unavailable');  // not the same as "no match"
  const seen = new Set();
  return rows
    .map((r) => ({ id: shortInstitutionId(r.id), name: r.display_name, place: placeOf(r) }))
    .filter((r) => r.id && r.name && !seen.has(r.id) && seen.add(r.id))
    .slice(0, 10);
}

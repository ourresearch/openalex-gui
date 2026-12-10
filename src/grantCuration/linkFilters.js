// Filters for the link-check lists (oxjob #3033): by funder, by grant and by likelihood, each option with the count
// it would show given the other filters. Used by Check my funding links (both lists) and the funder Inbox suggestions.
// A suggestion is {kind:'funder'|'award'|'unmatched', id, name, funderId?, funderName?, strong}.

export const FLAG_LEVELS = [
  { value: 'strong', title: 'Likely wrong' },
  { value: 'check', title: 'Worth a check' },
];
export const MISSING_LEVELS = [
  { value: 'strong', title: 'Strong match' },
  { value: 'check', title: 'Possible' },
];
export const EMPTY_FILTERS = Object.freeze({ funder: null, grant: null, level: null });
export const PAGE_SIZE = 10;

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

// The funder a suggestion is about: the funder itself, or the grant's funder. Keyed by id when there is one, else name.
export function funderOf(s) {
  if (s.kind === 'award') {
    if (!s.funderId && !s.funderName) return null;
    return { value: s.funderId ? `id:${s.funderId}` : `name:${norm(s.funderName)}`, title: s.funderName || s.funderId };
  }
  if (!s.id && !s.name) return null;
  return { value: s.id ? `id:${s.id}` : `name:${norm(s.name)}`, title: s.name || s.id };
}

// The grant a suggestion is about; null for a funder suggestion.
export function grantOf(s) {
  if (s.kind !== 'award') return null;
  return { value: s.id || `name:${norm(s.name)}`, title: s.name || s.id };
}

export const levelOf = (s) => (s.strong ? 'strong' : 'check');

// A funder suggestion and a grant suggestion can name the same funder by id on one and by name on the other (a
// grant whose funder record wasn't fetched). Map name keys onto the id key wherever both are seen.
function funderKeyMap(list) {
  const byName = {};
  list.forEach((s) => {
    const f = funderOf(s);
    if (f?.value.startsWith('id:')) byName[norm(f.title)] = f.value;
  });
  return (f) => (f && f.value.startsWith('name:') && byName[f.value.slice(5)] ? { ...f, value: byName[f.value.slice(5)] } : f);
}

const matches = (s, filters, fkey, skip) => {
  if (skip !== 'funder' && filters.funder && fkey(funderOf(s))?.value !== filters.funder) return false;
  if (skip !== 'grant' && filters.grant && grantOf(s)?.value !== filters.grant) return false;
  if (skip !== 'level' && filters.level && levelOf(s) !== filters.level) return false;
  return true;
};

export function filterSuggestions(list, filters = EMPTY_FILTERS) {
  const fkey = funderKeyMap(list);
  return list.filter((s) => matches(s, filters, fkey));
}

// Options for each filter, counted over the suggestions the other two filters leave. A selected option stays listed
// even at zero, so it can be seen and cleared. Funders and grants are ordered by count, then name.
export function filterOptions(list, filters = EMPTY_FILTERS, levels = FLAG_LEVELS) {
  const fkey = funderKeyMap(list);
  const tally = (dim, pick) => {
    const m = new Map();
    list.filter((s) => matches(s, filters, fkey, dim)).forEach((s) => {
      const o = pick(s);
      if (!o) return;
      const cur = m.get(o.value) || { ...o, count: 0 };
      cur.count += 1;
      m.set(o.value, cur);
    });
    return m;
  };
  const sorted = (m, selected, allPick) => {
    if (selected && !m.has(selected)) {
      const o = list.map(allPick).find((x) => x?.value === selected);
      m.set(selected, { value: selected, title: o?.title || selected, count: 0 });
    }
    return [...m.values()].sort((a, b) => b.count - a.count || String(a.title).localeCompare(String(b.title)));
  };
  const funders = sorted(tally('funder', (s) => fkey(funderOf(s))), filters.funder, (s) => fkey(funderOf(s)));
  const grants = sorted(tally('grant', grantOf), filters.grant, grantOf);
  const lv = tally('level', (s) => ({ value: levelOf(s) }));
  return {
    funders,
    grants,
    levels: levels.map((l) => ({ ...l, count: lv.get(l.value)?.count || 0 })),
  };
}

export const activeFilterCount = (filters) => ['funder', 'grant', 'level'].filter((k) => filters[k]).length;

// "Title (n)", for a select item.
export const withCount = (o) => `${o.title} (${o.count})`;

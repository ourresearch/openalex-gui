// "Current institution" on an author profile (oxjob #4071): where they work now, set by them or by their institution's
// curators, never by us. The rules the page needs, with no Vue or network in them.
import { isOpenCuration, latestCurationBy } from '@/composables/useCurationDescriptor';
import { shortInstitutionId } from '@/components/User/institutionAnswer.js';

/**
 * What the line under the name shows: the institutions the API serves, then those added and not served yet.
 * `pending`: 'add', 'remove' or null; `curationId` is the edit that waits, for undoing it. The newest edit of an
 * institution speaks for it. `names`: {short id: name} for the added ones, which a curation carries as an id only.
 */
export function currentInstitutionRows(live, curations, names = {}) {
  const latest = latestCurationBy(curations, (c) => shortInstitutionId(c.value));
  const rows = (live || []).filter((i) => i?.id).map((inst) => {
    const id = shortInstitutionId(inst.id);
    const edit = latest[id];
    const removing = isOpenCuration(edit) && edit.action === 'remove';
    return {
      id, name: inst.display_name || id, lineage: inst.lineage || [],
      pending: removing ? 'remove' : null, curationId: removing ? edit.id : null,
    };
  });
  const shown = new Set(rows.map((r) => r.id));
  Object.entries(latest)
    .filter(([id, c]) => !shown.has(id) && c.action === 'add' && isOpenCuration(c))
    .sort(([, a], [, b]) => ((a.created || '') < (b.created || '') ? -1 : 1))
    .forEach(([id, c]) => rows.push({ id, name: names[id] || id, lineage: [], pending: 'add', curationId: c.id }));
  return rows;
}

/**
 * The institution to ask an author about ("Do you work at X now?"), or null. `account`: {id, name}, the one on their own
 * account. Asked only while the profile shows none, and not again about one they took off (whatever became of that edit).
 */
export function institutionToAsk(account, rows, curations) {
  if (!account || rows.length) return null;
  const newest = latestCurationBy(curations, (c) => shortInstitutionId(c.value))[account.id];
  return newest?.action === 'remove' ? null : account;
}

/** Is an institution with this lineage the organization's own, or under it? users-api's org_may_curate_institution. */
export function inOrganization(organization, lineage) {
  const ids = (lineage || []).map(shortInstitutionId);
  return !!organization && [organization.id, ...organization.reseedIds].some((id) => ids.includes(id));
}

/**
 * The institutions a Member's curator may add to this profile: their organization's own, then those under it that the
 * author's papers already name (a university's hospital, a system's campus).
 */
export function organizationChoices(organization, lastKnown) {
  if (!organization) return [];
  const under = (lastKnown || [])
    .filter((i) => i?.id && inOrganization(organization, i.lineage))
    .map((i) => ({ id: shortInstitutionId(i.id), name: i.display_name }))
    .filter((i) => i.id !== organization.id);
  return [{ id: organization.id, name: organization.name }, ...under];
}

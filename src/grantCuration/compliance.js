// Open-access compliance for the funder view (oxjob #3033), computed in the browser from the public API, on the AHA
// dashboard's pattern. The funder sets its policy; users-api stores it as organizations.funder_policy.
//
// A work is in scope when it is of a covered type and one of its grants from this funder started on or after
// `applies_from` (when none of its grants has a known start date, its publication date decides).
// Then, looking at its locations:
//   compliant      an open copy that meets the policy (licence, and a repository copy when required)
//   non_compliant  open copies, but none meets the policy, and the embargo has run out
//   overdue        no open copy at all, and the embargo has run out
//   not_yet_due    no qualifying copy yet, still inside the embargo

export const DEFAULT_POLICY = {
  embargo_months: 6,
  licenses: ['cc-by'],
  require_repository: false,
  applies_from: '',
  types: ['article', 'review', 'preprint'],
};

export const LICENSE_OPTIONS = [
  { value: 'cc-by', title: 'CC BY' },
  { value: 'cc-by-sa', title: 'CC BY-SA' },
  { value: 'cc-by-nd', title: 'CC BY-ND' },
  { value: 'cc-by-nc', title: 'CC BY-NC' },
  { value: 'cc-by-nc-sa', title: 'CC BY-NC-SA' },
  { value: 'cc-by-nc-nd', title: 'CC BY-NC-ND' },
  { value: 'cc0', title: 'CC0' },
  { value: 'public-domain', title: 'Public domain' },
  { value: 'other-oa', title: 'Other open licence' },
];

export const STATUS_LABELS = {
  compliant: 'Compliant',
  non_compliant: 'Non-compliant',
  overdue: 'Overdue',
  not_yet_due: 'Not yet due',
};

export function normalizePolicy(policy) {
  const p = { ...DEFAULT_POLICY, ...(policy || {}) };
  p.embargo_months = Math.max(0, Number.isFinite(+p.embargo_months) ? +p.embargo_months : DEFAULT_POLICY.embargo_months);
  p.licenses = Array.isArray(p.licenses) ? p.licenses : [];
  p.types = Array.isArray(p.types) ? p.types : [];
  p.require_repository = !!p.require_repository;
  p.applies_from = p.applies_from || '';
  return p;
}

export function monthsBetween(fromIso, to = new Date()) {
  if (!fromIso) return null;
  const d = new Date(`${String(fromIso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return (to.getUTCFullYear() - d.getUTCFullYear()) * 12 + (to.getUTCMonth() - d.getUTCMonth())
    - (to.getUTCDate() < d.getUTCDate() ? 1 : 0);
}

// The embargo's end date (ISO) for a publication date.
export function dueDate(publicationDate, embargoMonths) {
  if (!publicationDate) return null;
  const d = new Date(`${String(publicationDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + embargoMonths);
  return d.toISOString().slice(0, 10);
}

function qualifies(loc, policy) {
  if (!loc?.is_oa) return false;
  if (policy.licenses.length && !policy.licenses.includes(loc.license)) return false;
  if (policy.require_repository && loc.source?.type !== 'repository') return false;
  return true;
}

// funderId: short id. awardStarts: {G short id: 'YYYY-MM-DD'} for the funder's grants on these works.
export function inScope(work, policyIn, { funderId, awardStarts = {} } = {}) {
  const policy = normalizePolicy(policyIn);
  if (policy.types.length && !policy.types.includes(work.type)) return false;
  if (!policy.applies_from) return true;
  const sid = (id) => String(id || '').split('/').pop().toUpperCase();
  const starts = (work.awards || [])
    .filter((a) => !funderId || sid(a.funder_id) === funderId)
    .map((a) => awardStarts[sid(a.id)])
    .filter(Boolean);
  if (starts.length) return starts.some((s) => s >= policy.applies_from);
  return (work.publication_date || '') >= policy.applies_from;
}

export function classify(work, policyIn, now = new Date()) {
  const policy = normalizePolicy(policyIn);
  const locations = work.locations?.length ? work.locations : [work.best_oa_location, work.primary_location].filter(Boolean);
  const good = locations.find((l) => qualifies(l, policy));
  if (good) return { status: 'compliant', location: good };
  const months = monthsBetween(work.publication_date, now);
  const due = dueDate(work.publication_date, policy.embargo_months);
  if (months !== null && months < policy.embargo_months) return { status: 'not_yet_due', due };
  const anyOpen = locations.some((l) => l?.is_oa);
  return { status: anyOpen ? 'non_compliant' : 'overdue', due };
}

export function summarize(works, policy, ctx = {}, now = new Date()) {
  const out = { compliant: [], non_compliant: [], overdue: [], not_yet_due: [], out_of_scope: 0 };
  (works || []).forEach((w) => {
    if (!inScope(w, policy, ctx)) { out.out_of_scope += 1; return; }
    const c = classify(w, policy, now);
    out[c.status].push({ work: w, ...c });
  });
  return out;
}

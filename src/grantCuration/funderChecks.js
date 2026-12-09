// Funder-side suggestions computed now from the public API (oxjob #3033 alpha), while walden's nightly exports
// (suggested claims, unresolved numbers, data health) are off:
// 1. works linked to this funder that look wrong (linkChecks.checkLinks, on the funder's recent works);
// 2. other OpenAlex funder records that may be this funder (same ROR, or a name that matches);
// 3. how many works name the funder with no grant at all, as a search link.
import { api } from '@/api';
import { mapPool } from '@/grantCuration/publicApi';
import { checkLinks, depositNamesFunder } from '@/grantCuration/linkChecks';
import { fetchFunders, fetchAwards, fetchDeposits } from '@/grantCuration/linkEvidence';

const sid = (id) => String(id || '').split('/').pop().toUpperCase();
const WORK_SELECT = 'id,doi,display_name,publication_year,type,authorships,funders,awards,abstract_inverted_index';

// Other records that may be the same funder. candidates: funder records from a ROR filter and a name search.
export function lookalikeRecords(funder, candidates) {
  const F = sid(funder?.id);
  const ror = String(funder?.ids?.ror || funder?.ror || '').toLowerCase();
  const seen = new Set([F]);
  const out = [];
  candidates.forEach((c) => {
    const C = sid(c.id);
    if (seen.has(C)) return;
    seen.add(C);
    const cRor = String(c.ids?.ror || c.ror || '').toLowerCase();
    const reasons = [];
    if (ror && cRor && ror === cRor) reasons.push('It has the same ROR id as your record.');
    const namesMatch = [c.display_name, ...(c.alternate_titles || [])].some((n) => depositNamesFunder({ name: n }, funder));
    if (namesMatch && (!c.country_code || !funder.country_code || c.country_code === funder.country_code)) {
      reasons.push(`Its name, "${c.display_name}", matches one of yours.`);
    }
    if (reasons.length) out.push({ funder: c, id: C, reasons, strong: reasons.length > 1 || !!(ror && ror === cRor) });
  });
  return out;
}

export async function gatherFunderChecks(funder, { sample = 100, depositMax = 60 } = {}) {
  const F = sid(funder?.id);
  if (!F) return null;
  const ror = funder?.ids?.ror || funder?.ror;
  const [recent, byRor, byName, noGrant, total] = await Promise.all([
    api.get('works', { filter: `funders.id:${F}`, sort: 'publication_date:desc', select: WORK_SELECT, 'per-page': sample }).catch(() => null),
    ror ? api.get('funders', { filter: `ror:${String(ror).split('/').pop()}`, 'per-page': 25 }).catch(() => null) : null,
    api.get('funders', { search: funder.display_name, 'per-page': 15 }).catch(() => null),
    api.get('works', { filter: `funders.id:${F},awards.id:null`, 'per-page': 1, select: 'id' }).catch(() => null),
    api.get('works', { filter: `funders.id:${F}`, 'per-page': 1, select: 'id' }).catch(() => null),
  ]);
  const works = recent?.results || [];
  const otherFunderIds = works.flatMap((w) => (w.funders || []).map((f) => f.id));
  const [funders, awards, deposits] = await Promise.all([
    fetchFunders([F, ...otherFunderIds]),
    fetchAwards(works.flatMap((w) => (w.awards || []).filter((a) => sid(a.funder_id) === F).map((a) => a.id))),
    fetchDeposits(works, { max: depositMax }),
  ]);
  funders[F] = { ...funders[F], ...funder };
  const flags = checkLinks({ works, funders, awards, deposits })
    .filter((s) => (s.kind === 'funder' && s.id === F) || (s.kind === 'award' && awards[s.id] && sid(awards[s.id].funder?.id) === F));
  const lookalikes = lookalikeRecords(funder, [...(byRor?.results || []), ...(byName?.results || [])]);
  // Counts for lookalikes, so a funder sees what a merge would bring.
  await mapPool(lookalikes, 3, async (l) => {
    const r = await api.get('awards', { filter: `funder.id:${l.id}`, 'per-page': 1, select: 'id' }).catch(() => null);
    l.awardsCount = r?.meta?.count ?? null;
  });
  return {
    F,
    sampled: works.length,
    depositsRead: Object.values(deposits).length,
    flags,
    lookalikes,
    worksTotal: total?.meta?.count ?? null,
    worksNoGrant: noGrant?.meta?.count ?? null,
    noGrantFilter: `funders.id:${F},awards.id:null`,
  };
}

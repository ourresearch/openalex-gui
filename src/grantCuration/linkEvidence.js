// Evidence for link checks (oxjob #3033): everything linkChecks.js scores, fetched in the browser from public sources.
// - OpenAlex: my works, funder and grant records, grants held by my co-authors, full-text hits for candidate funders.
// - The publisher's funding deposit: Crossref /works/{doi} `funder`, or DataCite /dois/{doi} `fundingReferences`.
// Every fetch is best effort: a failed source drops its signals, never the page.
import { api } from '@/api';
import { mapPool } from '@/grantCuration/publicApi';
import { normName, depositNamesFunder, investigatorIds } from '@/grantCuration/linkChecks';
import { suggestWorks } from '@/grantCuration/suggestions';

const sid = (id) => String(id || '').split('/').pop().toUpperCase();
const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const WORK_SELECT = 'id,doi,display_name,publication_year,type,primary_location,authorships,topics,primary_topic,funders,awards,abstract_inverted_index';
const FUNDER_SELECT = 'id,display_name,alternate_titles,country_code,ids';
// DOI prefixes registered with DataCite (repositories, preprint servers); everything else tries Crossref first.
const DATACITE_PREFIXES = new Set(['10.5281', '10.48550', '10.6084', '10.17605', '10.5061', '10.14288', '10.25384', '10.17632', '10.7910', '10.15468']);

async function safe(fn, fallback) {
  try {
    return await fn();
  } catch (e) {
    try {
      await new Promise((r) => setTimeout(r, 1200));
      return await fn();
    } catch (e2) {
      console.warn('link checks:', e2?.message || e2);
      return fallback;
    }
  }
}

export async function fetchMyWorks(authorShort, max = 400) {
  const all = [];
  let cursor = '*';
  while (cursor && all.length < max) {
    const resp = await safe(() => api.get('works', { filter: `authorships.author.id:${authorShort}`, select: WORK_SELECT, 'per-page': 100, cursor }), null);
    if (!resp?.results?.length) break;
    all.push(...resp.results);
    cursor = resp.meta?.next_cursor;
  }
  return all;
}

export async function fetchFunders(ids) {
  const out = {};
  const list = [...new Set(ids.map(sid).filter(Boolean))];
  await mapPool(chunks(list, 50), 3, async (c) => {
    const resp = await safe(() => api.get('funders', { filter: `openalex:${c.join('|')}`, select: FUNDER_SELECT, 'per-page': 50 }), null);
    (resp?.results || []).forEach((f) => { out[sid(f.id)] = f; });
  });
  return out;
}

export async function fetchAwards(ids) {
  const out = {};
  const list = [...new Set(ids.map(sid).filter(Boolean))];
  await mapPool(chunks(list, 50), 3, async (c) => {
    const resp = await safe(() => api.get('awards', { filter: `id:${c.join('|')}`, 'per-page': 50 }), null);
    (resp?.results || []).forEach((a) => { out[sid(a.id)] = a; });
  });
  return out;
}

// Grants with my co-authors (or me) as an investigator. The most frequent co-authors first, at most `maxPeople`.
export async function fetchCoauthorGrants(works, { maxPeople = 150 } = {}) {
  const freq = {};
  works.forEach((w) => {
    if ((w.authorships || []).length > 40) return; // big-team papers say little about who held which grant
    (w.authorships || []).forEach((a) => { const A = sid(a.author?.id); if (A) freq[A] = (freq[A] || 0) + 1; });
  });
  const people = Object.keys(freq).sort((a, b) => freq[b] - freq[a]).slice(0, maxPeople);
  const out = new Map();
  await mapPool(chunks(people, 50), 3, async (c) => {
    let cursor = '*';
    let n = 0;
    while (cursor && n < 400) {
      const resp = await safe(() => api.get('awards', { filter: `investigators.author.id:${c.join('|')}`, 'per-page': 100, cursor }), null);
      if (!resp?.results?.length) break;
      resp.results.forEach((g) => out.set(sid(g.id), g));
      n += resp.results.length;
      cursor = resp.meta?.next_cursor;
    }
  });
  return [...out.values()];
}

const bareDoi = (doi) => String(doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();

async function crossrefFunders(doi) {
  const r = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(`crossref ${r.status}`);
  const m = (await r.json())?.message || {};
  return { source: 'crossref', funders: (m.funder || []).map((f) => ({ name: f.name, doi: f.DOI, award: f.award || [] })) };
}
async function dataciteFunders(doi) {
  const r = await fetch(`https://api.datacite.org/dois/${encodeURIComponent(doi)}`);
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(`datacite ${r.status}`);
  const a = (await r.json())?.data?.attributes || {};
  return { source: 'datacite', funders: (a.fundingReferences || []).map((f) => ({ name: f.funderName, doi: f.funderIdentifier, award: f.awardNumber ? [f.awardNumber] : [] })) };
}

// {W: {source, funders:[{name, doi, award:[]}]}} for works with a DOI. A deposit with no funders is kept (it says the
// publisher sent none), a missing record is left out.
export async function fetchDeposits(works, { max = 200 } = {}) {
  const out = {};
  const withDoi = works.filter((w) => w.doi).slice(0, max);
  await mapPool(withDoi, 4, async (w) => {
    const doi = bareDoi(w.doi);
    const prefix = doi.split('/')[0];
    const order = DATACITE_PREFIXES.has(prefix) ? [dataciteFunders, crossrefFunders] : [crossrefFunders, dataciteFunders];
    for (const fn of order) {
      const d = await safe(() => fn(doi), null);
      if (d) { out[sid(w.id)] = d; return; }
      if (d === null) return; // an error, not a 404: don't try the other registry
    }
  });
  return out;
}

// Deposit names -> OpenAlex funder records: a name search, keeping only a candidate the name (or its Funder ID) really
// matches; a record already on my works wins over a lookalike (two records for one funder happen).
export async function resolveDepositNames(deposits, myFunders = {}, { max = 60 } = {}) {
  const entries = new Map();
  Object.values(deposits).forEach((d) => (d.funders || []).forEach((e) => {
    const k = normName(e.name);
    if (k && !entries.has(k)) entries.set(k, e);
  }));
  const out = {};
  await mapPool([...entries.entries()].slice(0, max), 3, async ([k, e]) => {
    const resp = await safe(() => api.get('funders', { search: e.name, select: FUNDER_SELECT, 'per-page': 8 }), null);
    const cands = [...(resp?.results || []), ...Object.values(myFunders)].filter((f) => depositNamesFunder(e, f));
    const seen = new Set();
    const uniq = cands.filter((f) => !seen.has(sid(f.id)) && seen.add(sid(f.id)));
    out[k] = uniq.find((f) => myFunders[sid(f.id)]) || uniq[0] || null;
  });
  return out;
}

const LEADING = /^(the|canada|canadian|national|us|u s|united states|american|european|swiss|german|french|australian|british)\s+/i;
const TRAILING_KIND = /^(\S{3,})\s+(charitable trusts?|foundation|trust|fund|institute)$/i;
// The phrases to look for in full text: the name, a long other name, the name without a leading country word
// ("Foundation for Innovation"), and for a co-author's funder the proper noun alone ("Pew", from "Pew Charitable Trusts").
export function fulltextPhrases(funder, { short = false } = {}) {
  const out = new Set();
  const name = String(funder?.display_name || '').replace(/[,()"]/g, ' ').replace(/\s+/g, ' ').trim();
  if (name.split(' ').length >= 2) out.add(name);
  (funder?.alternate_titles || []).filter((t) => t.split(/\s+/).length >= 3 && /^[\x20-\x7e]+$/.test(t)).slice(0, 1)
    .forEach((t) => out.add(t.replace(/[,()"]/g, ' ').trim()));
  const core = name.replace(LEADING, '');
  if (core !== name && core.split(' ').length >= 2) out.add(core);
  const m = name.match(TRAILING_KIND);
  if (short && m) out.add(m[1]);
  return [...out].slice(0, 3);
}

// {F: Set(W)}: which of my works (that don't link F) have F's name in OpenAlex's full text.
export async function fetchFulltextHits(works, candidates, { coauthorFunders = new Set(), maxFunders = 30 } = {}) {
  const out = {};
  const list = Object.values(candidates).slice(0, maxFunders);
  const jobs = [];
  list.forEach((f) => {
    const F = sid(f.id);
    const targets = works.filter((w) => !(w.funders || []).some((x) => sid(x.id) === F)).map((w) => sid(w.id));
    fulltextPhrases(f, { short: coauthorFunders.has(F) }).forEach((p) => chunks(targets, 50).forEach((c) => jobs.push({ F, p, c })));
  });
  await mapPool(jobs, 3, async ({ F, p, c }) => {
    const resp = await safe(() => api.get('works', {
      filter: `openalex:${c.join('|')},fulltext.search:${JSON.stringify(p)}`, select: 'id', 'per-page': 50,
    }), null);
    (resp?.results || []).forEach((w) => { (out[F] = out[F] || new Set()).add(sid(w.id)); });
  });
  return out;
}

// Everything for one profile. onStep(label) reports progress.
export async function gatherEvidence(authorShort, onStep = () => {}) {
  onStep('Reading your works');
  const works = await fetchMyWorks(authorShort);
  if (!works.length) return { works };
  const funderIds = works.flatMap((w) => (w.funders || []).map((f) => f.id));
  const awardIds = works.flatMap((w) => (w.awards || []).map((a) => a.id));
  onStep("Reading funder and grant records, and the publishers' funding records");
  const [funders, awards, deposits, coGrants] = await Promise.all([
    fetchFunders(funderIds), fetchAwards(awardIds), fetchDeposits(works), fetchCoauthorGrants(works),
  ]);
  onStep('Matching funder names');
  const resolved = await resolveDepositNames(deposits, funders);
  // Candidates for full-text checks: funders of my co-authors' grants first, then funders on my works, most frequent
  // first (fetchFulltextHits checks at most 30).
  const coFunderIds = [...new Set(coGrants.map((g) => sid(g.funder?.id)).filter(Boolean))];
  const coFunders = await fetchFunders(coFunderIds.filter((F) => !funders[F]));
  const freq = {};
  works.forEach((w) => (w.funders || []).forEach((f) => { freq[sid(f.id)] = (freq[sid(f.id)] || 0) + 1; }));
  const order = [...coFunderIds, ...Object.keys(freq).sort((a, b) => freq[b] - freq[a])];
  const all = { ...funders, ...coFunders };
  const candidates = {};
  order.forEach((F) => { if (all[F] && !candidates[F]) candidates[F] = all[F]; });
  onStep('Searching full text');
  const fulltextHits = await fetchFulltextHits(works, candidates, { coauthorFunders: new Set(coFunderIds) });
  return { works, funders, awards, deposits, coGrants, resolved, candidates, fulltextHits };
}

// My own grants' Suggestions v0 (works that may belong to them), as profile-level "possibly missing" grant links.
export function myGrantSuggestions({ works, coGrants, myAuthorId }) {
  const me = sid(myAuthorId);
  const out = [];
  coGrants.filter((g) => investigatorIds(g).has(me)).slice(0, 25).forEach((g) => {
    const linkedWorks = works.filter((w) => (w.awards || []).some((a) => sid(a.id) === sid(g.id)));
    suggestWorks({ award: g, works, linkedWorks, myAuthorId: me }).filter((s) => s.strong).forEach((s) => out.push({
      work: s.work, kind: 'award', id: sid(g.id), name: g.funder_award_id || g.display_name, funderName: g.funder?.display_name,
      funderId: sid(g.funder?.id) || undefined, score: Math.min(0.9, s.score), strong: true, reasons: ['You are an investigator on this grant.', ...s.reasons.map((r) => r.text)],
    }));
  });
  return out;
}

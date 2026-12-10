// Link checks (oxjob #3033, #2144 part C): on a researcher's own works, which funder and grant links look wrong, and
// which look missing. Scored in the browser from evidence the page can fetch (linkEvidence.js):
// - the work record (funders, awards, byline countries, title, abstract);
// - the publisher's funding deposit (Crossref funder list, or DataCite fundingReferences);
// - funder records (country, other names) and grant records (years, investigators, title);
// - grants held by the work's own authors (investigators), and OpenAlex full-text hits for candidate funder names.
// Every suggestion says why. Weights are hand-set on a 0-1 scale (calibrated on the oxjob's test list); a model can
// replace them later with the same reasons.
import { tokens, abstractText, cosine, idfModel } from '@/grantCuration/suggestions';

export const FLAG_MIN = 0.3; // shown under "Check these links"
export const FLAG_STRONG = 0.5; // "Likely wrong"
export const MISSING_MIN = 0.25;
export const MISSING_STRONG = 0.5;

const sid = (id) => String(id || '').split('/').pop().toUpperCase();
const GENERIC = new Set(('the of and for in de la le des du der und fur to on at a an foundation fund trust trusts charitable '
  + 'research council national institute institutes association society agency department ministry science sciences '
  + 'university program programme international center centre health canada canadian american us usa european').split(' '));
const GOVERNMENT = /\b(ministry|ministerium|ministeriet|ministère|ministere|ministerio|ministero|departement|department of|government of|bundesministerium)\b|ministeriet\b|ministerie\b/i;

// Award-scheme acronyms that funder matching has mistaken for a funder's own acronym: acronym -> the scheme and
// the funder that runs it (a short id or a name). Flagged only when the scheme's funder is on the work too.
export const ACRONYM_COLLISIONS = {
  USRA: { scheme: "NSERC's Undergraduate Student Research Award", owner: /\b(nserc|natural sciences and engineering research council)\b/i },
  CGS: { scheme: 'a Canada Graduate Scholarship', owner: /\b(nserc|sshrc|cihr|natural sciences and engineering)\b/i },
  PGS: { scheme: "NSERC's Postgraduate Scholarship", owner: /\b(nserc|natural sciences and engineering)\b/i },
  CRC: { scheme: 'a Canada Research Chair', owner: /\b(nserc|sshrc|cihr|canada research chairs?)\b/i },
  ERC: { scheme: 'a European Research Council grant', owner: /european research council/i },
};

export function normName(s) {
  return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\bthe\b/g, ' ').replace(/\s+/g, ' ').trim();
}
const stem = (t) => t.replace(/(ian|ean|an|a|s)$/, '');
const tokenSet = (s) => new Set(normName(s).split(' ').filter((t) => t && !['of', 'for', 'and', 'in', 'de', 'la', 'du'].includes(t)).map(stem));
function jaccard(a, b) {
  const A = tokenSet(a);
  const B = tokenSet(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  A.forEach((t) => { if (B.has(t)) n += 1; });
  return n / (A.size + B.size - n);
}

// "Universities Space Research Association" -> "USRA"; plus all-caps other names ("NSERC").
export function acronyms(funder) {
  const out = new Set();
  const names = [funder?.display_name, ...(funder?.alternate_titles || [])].filter(Boolean);
  names.forEach((n) => {
    if (/^[A-Z][A-Z0-9&-]{1,9}$/.test(n.trim())) out.add(n.trim().replace(/[^A-Z0-9]/g, ''));
    const paren = n.match(/\(([A-Z][A-Z0-9-]{1,9})\)/);
    if (paren) out.add(paren[1].replace(/-/g, ''));
  });
  const words = String(funder?.display_name || '').split(/\s+/).filter((w) => /^[A-Z]/.test(w));
  if (words.length >= 3) out.add(words.map((w) => w[0]).join(''));
  return [...out];
}

export function funderNames(funder) {
  return [funder?.display_name, ...(funder?.alternate_titles || [])].filter(Boolean);
}

const crossrefId = (s) => (String(s || '').match(/10\.13039\/([0-9a-z]+)/i) || [])[1] || '';
export function funderCrossrefIds(funder) {
  const ids = new Set();
  const c = funder?.ids?.crossref;
  if (c) ids.add(String(c).split('/').pop());
  const d = crossrefId(funder?.ids?.doi);
  if (d) ids.add(d);
  return ids;
}

// Does this deposit entry ({name, doi, award}) name this funder?
export function depositNamesFunder(entry, funder) {
  const cid = crossrefId(entry?.doi);
  if (cid && funderCrossrefIds(funder).has(cid)) return true;
  const en = normName(entry?.name);
  if (!en) return false;
  const acr = acronyms(funder).map((a) => a.toLowerCase());
  return funderNames(funder).some((n) => {
    const nn = normName(n);
    return nn && (nn === en || jaccard(n, entry.name) >= 0.75 || (nn.length >= 12 && en.includes(nn)));
  }) || acr.some((a) => a.length >= 3 && new RegExp(`(^| )${a}( |$)`).test(en));
}

const normNumber = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// A grant number and a deposit's award string are the same number: equal, or one ends with the other (OCE-0752523).
export function sameNumber(a, b) {
  const x = normNumber(a);
  const y = normNumber(b);
  if (x.length < 4 || y.length < 4) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return x === y || long.endsWith(short) || (short.length >= 5 && long.includes(short));
}
const depositAwards = (deposit) => (deposit?.funders || []).flatMap((e) => (Array.isArray(e.award) ? e.award : [e.award]).filter(Boolean));

export function workCountries(work) {
  const out = new Set();
  (work?.authorships || []).forEach((a) => {
    (a.countries || []).forEach((c) => out.add(String(c).toUpperCase()));
    (a.institutions || []).forEach((i) => { if (i?.country_code) out.add(String(i.country_code).toUpperCase()); });
  });
  return out;
}
const bylineIds = (work) => new Set((work?.authorships || []).map((a) => sid(a.author?.id)).filter(Boolean));
const institutionNames = (work) => new Set((work?.authorships || []).flatMap((a) => (a.institutions || []).map((i) => normName(i.display_name))));

function countryName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}
const listNames = (names) => {
  const u = [...new Set(names)];
  if (u.length <= 1) return u.join('');
  return `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`;
};

export function investigatorIds(award) {
  const ids = new Set();
  ['lead_investigator', 'co_lead_investigator'].forEach((r) => { if (award?.[r]?.author?.id) ids.add(sid(award[r].author.id)); });
  (award?.investigators || []).forEach((x) => { if (x?.author?.id) ids.add(sid(x.author.id)); });
  return ids;
}
const yearOf = (award, k) => award?.[`${k}_year`] || (award?.[`${k}_date`] ? +String(award[`${k}_date`]).slice(0, 4) : null);
const workText = (w) => `${w.display_name || w.title || ''} ${abstractText(w.abstract_inverted_index)}`;
const SKIP_WORK_TYPES = new Set(['erratum', 'retraction', 'peer-review', 'supplementary-materials', 'paratext']);
const CORRECTION_TITLE = /^(corrigendum|erratum|correction|retraction)\b/i;
const distinctive = (name) => normName(name).split(' ').filter((t) => t.length >= 3 && !GENERIC.has(t));

// Funder links on my works that look wrong.
// works: my works. funders: {F: funder record}. awards: {G: award record}. deposits: {W: {source, funders:[{name, doi,
// award}]} | null}. Returns [{work, kind:'funder'|'award', id, name, score, strong, reasons:[text]}], worst first.
export function checkLinks({ works = [], funders = {}, awards = {}, deposits = {} }) {
  const out = [];
  const funderWorkCount = {};
  works.forEach((w) => (w.funders || []).forEach((f) => { funderWorkCount[sid(f.id)] = (funderWorkCount[sid(f.id)] || 0) + 1; }));
  const docs = works.map((w) => tokens(workText(w)));
  const model = idfModel(docs);

  works.forEach((w, wi) => {
    const dep = deposits[sid(w.id)];
    const depFunders = dep?.funders || [];
    const countries = workCountries(w);
    const byline = bylineIds(w);
    const insts = institutionNames(w);
    const text = `${w.display_name || ''} ${abstractText(w.abstract_inverted_index)}`;
    const linked = (w.funders || []).map((f) => ({ ...(funders[sid(f.id)] || {}), ...f, id: sid(f.id) }));
    const allNames = [...linked.map((f) => f.display_name), ...depFunders.map((e) => e.name)].join(' | ');

    linked.forEach((f) => {
      const reasons = [];
      let score = 0;
      const name = f.display_name || f.id;
      const fAwards = (w.awards || []).filter((a) => sid(a.funder_id) === f.id);
      const inDeposit = depFunders.some((e) => depositNamesFunder(e, f));
      const foreign = f.country_code && countries.size && !countries.has(String(f.country_code).toUpperCase());
      const isGov = GOVERNMENT.test(funderNames(f).join(' | '));
      if (depFunders.length && !inDeposit) {
        score += 0.3;
        reasons.push(`The publisher's funding record names ${listNames(depFunders.map((e) => e.name))}, but not ${name}.`);
      }
      if (foreign && isGov) {
        score += 0.5;
        reasons.push(`${name} is a government body in ${countryName(f.country_code)}, and none of the authors work there. A generic name such as "Ministry of Environment" may have been matched to the wrong country.`);
      } else if (foreign) {
        score += 0.1;
        reasons.push(`${name} is based in ${countryName(f.country_code)}; none of the authors' institutions are.`);
      }
      // A second funder with the same distinctive name (Tides Foundation, Tides Canada): the one in the authors'
      // country is the likely match, the foreign one the likely mistake.
      const myTokens = distinctive(name);
      const inCountry = (g) => g.country_code && countries.has(String(g.country_code).toUpperCase());
      const siblings = linked.filter((g) => g.id !== f.id && distinctive(g.display_name).some((t) => myTokens.includes(t)));
      if (foreign && siblings.some(inCountry)) {
        score += 0.3;
        reasons.push(`${siblings.find(inCountry).display_name} is also listed. One acknowledgement may have been matched to both.`);
      } else if (!foreign && siblings.some((g) => g.country_code && !inCountry(g))) {
        score -= 0.1;
      }
      acronyms(f).forEach((acr) => {
        const c = ACRONYM_COLLISIONS[acr];
        if (c && c.owner.test(allNames) && !c.owner.test(name)) {
          score += 0.3;
          reasons.push(`"${acr}" in a funding statement usually means ${c.scheme}, not ${name}.`);
        }
      });
      // Named in the title or abstract: the work may be about this organization rather than funded by it.
      const subjectHit = [name, ...acronyms(f).filter((a) => a.length >= 3)].some((n) => {
        const esc = String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return n && new RegExp(`(^|[^A-Za-z])${esc}([^A-Za-z]|$)`, n === n.toUpperCase() ? '' : 'i').test(text);
      });
      if (subjectHit && !inDeposit && !fAwards.length) {
        score += 0.5;
        reasons.push(`${name} is named in the title or abstract as part of what the work studies. Being studied isn't the same as funding it.`);
      }
      // Evidence that the link is right.
      if (insts.has(normName(name)) && !inDeposit) {
        score += 0.05;
        reasons.push(`${name} is also an author's institution; an affiliation can be mistaken for funding.`);
      }
      if (inDeposit && !(foreign && isGov)) score -= 0.4;
      if (fAwards.some((a) => depositAwards(dep).some((n) => sameNumber(a.funder_award_id, n)))) score -= 0.4;
      if (fAwards.some((a) => [...investigatorIds(awards[sid(a.id)] || {})].some((i) => byline.has(i)))) score -= 0.3;
      if ((funderWorkCount[f.id] || 0) >= 3 && !foreign) score -= 0.15;
      if (score >= FLAG_MIN) out.push({ work: w, kind: 'funder', id: f.id, name, score: round(score), strong: score >= FLAG_STRONG, reasons });
    });

    (w.awards || []).forEach((a) => {
      const g = { ...a, ...(awards[sid(a.id)] || {}) };
      const reasons = [];
      let score = 0;
      const label = g.funder_award_id || g.display_name || sid(a.id);
      const y = w.publication_year;
      const start = yearOf(g, 'start');
      const end = yearOf(g, 'end');
      const numberInDeposit = depositAwards(dep).some((n) => sameNumber(g.funder_award_id, n));
      if (y && start && y < start - 1) {
        score += 0.45;
        reasons.push(`Published in ${y}, before the grant began (${start}).`);
      } else if (y && end && y > end + 5) {
        score += 0.3;
        reasons.push(`Published in ${y}, more than five years after the grant ended (${end}).`);
      }
      const depNumbers = depositAwards(dep).filter((n) => /\d/.test(n));
      if (depNumbers.length && !numberInDeposit) {
        score += 0.2;
        reasons.push(`The publisher's funding record gives grant numbers (${listNames(depNumbers.slice(0, 4))}), but not ${label}.`);
      }
      const gText = tokens(`${g.display_name || ''} ${g.description || ''}`);
      if (gText.length >= 4 && docs[wi].length >= 4 && score > 0) {
        const sim = cosine(model.vec(gText), model.vec(docs[wi]));
        if (sim < 0.03) {
          score += 0.15;
          reasons.push("The grant's title shares almost no words with this work's title and abstract.");
        }
      }
      const inv = investigatorIds(g);
      if (inv.size && ![...inv].some((i) => byline.has(i)) && score > 0) {
        score += 0.05;
        reasons.push('None of the grant\'s investigators is an author of this work.');
      }
      if (numberInDeposit) score -= 0.5;
      if ([...inv].some((i) => byline.has(i))) score -= 0.2;
      if (score >= FLAG_MIN) out.push({ work: w, kind: 'award', id: sid(a.id), name: label, funderName: g.funder?.display_name || a.funder_display_name,
        funderId: sid(g.funder?.id || a.funder_id) || undefined, score: round(score), strong: score >= FLAG_STRONG, reasons });
    });
  });
  return out.sort((a, b) => b.score - a.score);
}

// Links that look missing.
// resolved: {normName(deposit entry name): funder record | null}, from linkEvidence.resolveDepositNames.
// fulltextHits: {F: Set(W)} works whose full text names candidate funder F.
// candidateFunders: {F: funder record}, for full-text hits. coGrants: award records held by my co-authors (or me).
// Returns [{work, kind:'funder'|'award'|'unmatched', id, name, score, strong, reasons}], best first.
export function findMissing({ works = [], deposits = {}, resolved = {}, fulltextHits = {}, candidateFunders = {}, coGrants = [], myAuthorId = '' }) {
  const out = [];
  const me = sid(myAuthorId);
  const docs = works.map((w) => tokens(workText(w)));
  const model = idfModel(docs);

  works.forEach((w, wi) => {
    const W = sid(w.id);
    const dep = deposits[W];
    const have = new Set((w.funders || []).map((f) => sid(f.id)));
    const haveAwards = new Set((w.awards || []).map((a) => sid(a.id)));
    const haveNumbers = (w.awards || []).map((a) => a.funder_award_id).filter(Boolean);
    const linkedRecords = (w.funders || []).map((f) => ({ ...(candidateFunders[sid(f.id)] || {}), ...f }));
    const insts = institutionNames(w);
    const suggestedFunders = new Map(); // F -> reason source, so grant suggestions can lean on them

    // 1. The publisher's deposit names a funder the work doesn't link.
    const seen = new Set();
    (dep?.funders || []).forEach((e) => {
      if (!e?.name || linkedRecords.some((f) => depositNamesFunder(e, f))) return;
      // A scheme of a linked funder ("NSERC Postgraduate Scholarship"): already covered.
      if (linkedRecords.some((f) => [...funderNames(f), ...acronyms(f)].some((n) => {
        const nn = normName(n);
        return nn.length >= 4 && new RegExp(`(^| )${nn}( |$)`).test(normName(e.name));
      }))) return;
      const key = normName(e.name);
      if (seen.has(key)) return;
      seen.add(key);
      const rec = resolved[key];
      const source = dep.source === 'datacite' ? 'The DataCite record' : "The publisher's funding record (Crossref)";
      const awardTxt = (Array.isArray(e.award) ? e.award : [e.award]).filter(Boolean).join(', ');
      if (rec && !have.has(sid(rec.id))) {
        suggestedFunders.set(sid(rec.id), 'deposit');
        out.push({ work: w, kind: 'funder', id: sid(rec.id), name: rec.display_name, score: 0.7, strong: true,
          reasons: [`${source} names "${e.name}"${awardTxt ? ` (${awardTxt})` : ''}, but OpenAlex doesn't link ${rec.display_name}.`] });
      } else if (rec === null) {
        out.push({ work: w, kind: 'unmatched', id: '', name: e.name, score: 0.5, strong: true,
          reasons: [`${source} names "${e.name}", which matches no OpenAlex funder record. Tell us and we'll add it.`] });
      }
    });

    // 2. The full text names a funder from my other works or my co-authors' grants.
    Object.entries(fulltextHits).forEach(([F, set]) => {
      if (!set?.has?.(W) || have.has(F) || suggestedFunders.has(F)) return;
      const f = candidateFunders[F];
      if (!f) return;
      if (insts.has(normName(f.display_name))) return; // an affiliation, not funding
      suggestedFunders.set(F, 'fulltext');
      out.push({ work: w, kind: 'funder', id: F, name: f.display_name, score: 0.45, strong: false,
        reasons: [`OpenAlex's copy of the full text names ${f.display_name}, but the work doesn't link it.`] });
    });

    // 3. Grants held by this work's own authors, running when it was written (from the start year to 3 years after
    // the end). Not on corrections. A work with no funder at all gets only my own grant, or a grant its holder led
    // whose title is close to the work's.
    const y = w.publication_year;
    if (SKIP_WORK_TYPES.has(w.type) || CORRECTION_TITLE.test(w.display_name || '')) return;
    const fundersNamed = new Set([...have, ...suggestedFunders.keys()]);
    const cands = [];
    coGrants.forEach((g) => {
      const G = sid(g.id);
      if (haveAwards.has(G) || haveNumbers.some((n) => sameNumber(n, g.funder_award_id))) return;
      const inv = investigatorIds(g);
      const holder = (w.authorships || []).find((a) => inv.has(sid(a.author?.id)));
      if (!holder) return;
      const start = yearOf(g, 'start');
      const end = yearOf(g, 'end') || start;
      if (!y || !start || y < start || y > (end || start) + 3) return;
      const F = sid(g.funder?.id);
      const reasons = [];
      const lead = sid(g.lead_investigator?.author?.id) === sid(holder.author?.id);
      const mine = me && sid(holder.author?.id) === me;
      const gt = tokens(`${g.display_name || ''} ${g.description || ''}`);
      const sim = gt.length >= 3 ? cosine(model.vec(gt), model.vec(docs[wi])) : 0;
      const who = mine ? 'You' : (holder.author?.display_name || 'An author');
      reasons.push(`${who} ${lead ? 'led' : (mine ? 'were an investigator on' : 'was an investigator on')} this grant (${start}${end && end !== start ? `–${end}` : ''}), and the work came out in ${y}.`);
      let score;
      let named = false;
      if (fundersNamed.has(F)) {
        named = true;
        score = 0.45 + (lead ? 0.05 : 0);
        const how = have.has(F) ? 'names' : 'appears to name';
        reasons.push(`The work ${how} ${g.funder?.display_name || 'this funder'}${have.has(F) ? ', with no grant number from it' : ''}.`);
      } else if (!have.size && (mine || (lead && sim >= 0.1))) {
        score = 0.25;
        reasons.push('OpenAlex lists no funder for this work, so its funding statement may not have been read.');
      } else {
        return;
      }
      if (sim >= 0.1) {
        score += Math.min(0.15, sim);
        reasons.push("The grant's title is close to this work's title and abstract.");
      }
      cands.push({ work: w, kind: 'award', id: G, name: g.funder_award_id || g.display_name || G, funderName: g.funder?.display_name,
        funderId: F, score, reasons, named });
    });
    // Per funder: duplicate records of one number count once; when several grants fit, none is a strong match (the
    // researcher picks), and at most two show. A work with no funder gets at most one suggestion.
    const byFunder = {};
    cands.sort((a, b) => b.score - a.score).forEach((c) => {
      const list = (byFunder[c.funderId] = byFunder[c.funderId] || []);
      if (!list.some((x) => sameNumber(x.name, c.name))) list.push(c);
    });
    let unnamedShown = 0;
    Object.values(byFunder).forEach((list) => {
      list.slice(0, 2).forEach((c) => {
        if (!c.named && unnamedShown >= 1) return;
        if (!c.named) unnamedShown += 1;
        const reasons = list.length > 1
          ? [...c.reasons, `${list.length} grants from ${c.funderName || 'this funder'} fit this work; pick the one that funded it.`]
          : c.reasons;
        if (c.score >= MISSING_MIN) {
          out.push({ ...c, named: undefined, reasons, score: round(c.score), strong: list.length === 1 && c.score >= MISSING_STRONG });
        }
      });
    });
  });
  return out.sort((a, b) => b.score - a.score);
}

function round(x) {
  return Math.round(x * 1000) / 1000;
}

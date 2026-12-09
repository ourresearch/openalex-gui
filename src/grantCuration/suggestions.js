// Suggestions v0 (oxjob #3033): works of mine that a grant may have funded, scored in the browser from the public API.
// A port of the #2144 mock-up's scoring, which its notes call untested; the Qwen3 award embeddings (#2144 part C)
// replace it, with the same boosts.
//
// - Window: works from the grant's start year to its end year + 3, minus those already linked to the grant.
// - Score: TF-IDF cosine between the grant's title + description and the work's title + abstract (IDF over my works),
//   plus +0.15 for an OpenAlex topic shared with the grant (+0.05 for the same subfield), +0.25 when the work names the
//   grant's funder but none of that funder's grants, +0.15 when a co-author is an investigator on the grant, and +0.5
//   when another version of the work (same title) is already linked.
// - Shown: the top 10 groups scoring >= 0.2; >= 0.4 is "Strong match".

const STOP = new Set(('the of and to in a for on with by from is are be as at or an this that we will our these which '
  + 'their it its can how whether into than more less vs between study studies using use based effect effects impact').split(' '));
const SKIP_TYPES = new Set(['erratum', 'retraction', 'peer-review', 'supplementary-materials', 'paratext', 'other']);
export const STRONG = 0.4;
export const MIN_SCORE = 0.2;
export const MAX_SUGGESTIONS = 10;

const sid = (id) => String(id || '').split('/').pop().toUpperCase();

export function tokens(text) {
  return (String(text || '').toLowerCase().match(/[a-z]{3,}/g) || []).filter((t) => !STOP.has(t));
}

export function abstractText(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const pos = [];
  Object.entries(inv).forEach(([word, idx]) => (idx || []).forEach((i) => { pos[i] = word; }));
  return pos.filter(Boolean).join(' ');
}

// Same title, ignoring case and punctuation: a preprint and its article.
export const titleKey = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function idfModel(docs) {
  const df = new Map();
  docs.forEach((d) => new Set(d).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
  const n = docs.length;
  const vec = (toks) => {
    const counts = new Map();
    toks.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    const v = new Map();
    counts.forEach((c, t) => v.set(t, (1 + Math.log(c)) * Math.log((n + 1) / ((df.get(t) || 0) + 1))));
    return v;
  };
  return { vec };
}

export function cosine(a, b) {
  let num = 0;
  a.forEach((v, t) => { num += v * (b.get(t) || 0); });
  const norm = (m) => Math.sqrt([...m.values()].reduce((s, v) => s + v * v, 0));
  const den = norm(a) * norm(b);
  return den ? num / den : 0;
}

function investigatorIds(award) {
  const ids = new Set();
  ['lead_investigator', 'co_lead_investigator'].forEach((role) => {
    const a = award?.[role]?.author?.id;
    if (a) ids.add(sid(a));
  });
  (award?.investigators || []).forEach((x) => { if (x?.author?.id) ids.add(sid(x.author.id)); });
  return ids;
}

// award: an /awards record. works: my works (with title, abstract_inverted_index, topics, primary_topic, funders,
// awards, authorships). linkedWorks: works already linked to the award. myAuthorId: short id.
// Returns [{work, versions:[work], score, reasons:[{kind, text}], strong}], best first.
export function suggestWorks({ award, works, linkedWorks = [], myAuthorId, nowYear = new Date().getFullYear() }) {
  if (!award || !works?.length) return [];
  const docs = works.map((w) => tokens(`${w.display_name || w.title || ''} ${abstractText(w.abstract_inverted_index)}`));
  const model = idfModel(docs);
  const grantVec = model.vec(tokens(`${award.display_name || ''} ${award.description || ''}`));
  const grantTopics = new Set((award.topics || []).map((t) => t.id));
  const grantSubfield = award.primary_topic?.subfield?.id;
  const funderId = sid(award.funder?.id);
  const funderName = award.funder?.display_name || 'the funder';
  const inv = investigatorIds(award);
  if (myAuthorId) inv.delete(sid(myAuthorId));
  const lo = award.start_year || (award.start_date ? +award.start_date.slice(0, 4) : null);
  const end = award.end_year || (award.end_date ? +award.end_date.slice(0, 4) : null) || nowYear;
  const hi = end + 3;
  const linkedIds = new Set(linkedWorks.map((w) => sid(w.id)));
  const linkedTitles = new Set(linkedWorks.map((w) => titleKey(w.display_name || w.title)));

  const candidates = [];
  works.forEach((w, i) => {
    if (linkedIds.has(sid(w.id)) || SKIP_TYPES.has(w.type)) return;
    const y = w.publication_year || 0;
    if (lo && (y < lo || y > hi)) return;
    const reasons = [];
    let score = 0;
    const tsim = cosine(grantVec, model.vec(docs[i]));
    score += tsim;
    if (tsim >= 0.12) reasons.push({ kind: 'text', text: "Its title and abstract are close to the grant's summary." });
    const shared = (w.topics || []).find((t) => grantTopics.has(t.id));
    if (shared) {
      score += 0.15;
      reasons.push({ kind: 'topic', text: `Same research topic as the grant: ${shared.display_name}.` });
    } else if (grantSubfield && w.primary_topic?.subfield?.id === grantSubfield) {
      score += 0.05;
      reasons.push({ kind: 'subfield', text: `Same research area as the grant: ${w.primary_topic.subfield.display_name}.` });
    }
    const namesFunder = (w.funders || []).some((f) => sid(f.id) === funderId);
    const hasFundersGrant = (w.awards || []).some((a) => sid(a.funder_id) === funderId);
    if (namesFunder && !hasFundersGrant) {
      score += 0.25;
      reasons.push({ kind: 'funder', text: `Its funding information names ${funderName}, but gives no grant number.` });
    }
    const co = (w.authorships || []).find((a) => inv.has(sid(a.author?.id)));
    if (co) {
      score += 0.15;
      reasons.push({ kind: 'coinv', text: `Co-authored with ${co.author.display_name}, an investigator on this grant.` });
    }
    reasons.push({
      kind: 'window',
      text: y <= end ? `Published in ${y}, while the grant was running.` : `Published in ${y}, within 3 years of the grant ending.`,
    });
    candidates.push({ work: w, score, reasons });
  });

  // One answer per title: the best-scoring version leads, the rest ride along.
  const groups = new Map();
  candidates.sort((a, b) => b.score - a.score).forEach((c) => {
    const k = titleKey(c.work.display_name || c.work.title) || sid(c.work.id);
    const g = groups.get(k);
    if (g) { g.versions.push(c.work); return; }
    const grp = { key: k, work: c.work, versions: [], score: c.score, reasons: [...c.reasons] };
    if (linkedTitles.has(k)) {
      grp.score += 0.5;
      grp.reasons.unshift({ kind: 'version', text: 'Another version of this work is already linked to this grant.' });
    }
    groups.set(k, grp);
  });
  return [...groups.values()]
    .filter((g) => g.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SUGGESTIONS)
    .map((g) => ({ ...g, score: Math.round(g.score * 1000) / 1000, strong: g.score >= STRONG }));
}

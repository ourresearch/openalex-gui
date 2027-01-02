// Pure helpers for AddWorksSearch.vue. Kept in their own module so they
// can be unit-tested without mounting the component (see
// src/__tests__/addWorksSearch.helpers.test.js).

import {
  arabicSkeleton,
  foldName,
  hasArabicLetters,
  hasNonLatinLetters,
  latinSkeleton,
  romanizations,
  skeletonConsonants,
  skeletonsMatch,
  spellingKey,
} from './nameScripts.js';
import { everyWorkParam } from '@/worksCorpus';

// English function words that never appear in real personal names. Used to
// disqualify queries like "the state of oa" from the name-ladder path.
// Without this, `looksLikePersonName` passes those queries on the 2-4
// short-word heuristic, the ladder fires, and step 3's first-initial
// expansion produces phrases like `"t oa"` that match noise authorships
// (see oxjob #240 prod bug, 2026-05-25).
const NAME_STOPWORDS = new Set([
  'the', 'of', 'and', 'in', 'for', 'on', 'to', 'a', 'an', 'at',
  'with', 'from', 'by', 'is', 'as',
]);

// raw_author_name.search is fuzzy. We tighten it client-side with a
// deliberately shallow rule — surname must match exactly; the first given
// token must match OR be an initial of the other (so "j priem" still
// finds "Jason Priem", but "Richard J Priem" / co-authors of a Priem
// paper do not). oxjob #187 introduced this; oxjob #240 Phase 2 briefly
// dropped it on the wrong theory that quoted-phrase scoping made it
// redundant — restored 2026-05-25 after Kyle / @jason hit false-positive
// authorships in prod.
//
// Letters of every script survive (oxjob #1562): Latin accents fold away
// as before, but Cyrillic, Greek, CJK and other letters are kept as typed,
// so a non-Latin name has tokens to search and match on. Before #1562 only
// a-z survived and a Cyrillic name tokenized to [].
export function nameTokens(name) {
  let n = foldName(name)
    // Any space (no-break, ideographic) separates words; a full-width
    // comma (CJK) is a comma.
    .replace(/\s+/g, ' ')
    .replace(/，/g, ',')
    // Modifier letters (ʼ ʻ ˈ, U+02B0-02FF) are apostrophes and accents in
    // Latin names ("OʼNeill"): drop them like any other punctuation.
    .replace(/[^\p{L}\p{M}, ]|[\u02b0-\u02ff]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (n.includes(',')) {
    const p = n.split(',').map(x => x.trim()).filter(Boolean);
    n = `${p[1] ? p[1] + ' ' : ''}${p[0] || ''}`;
  }
  return n.split(/\s+/).filter(Boolean);
}

export function looksLikePersonName(query) {
  const words = (query || '').trim().split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  if (/\d/.test(query)) return false;
  if (/[;:?!]/.test(query)) return false;
  if (words.some(w =>
    NAME_STOPWORDS.has(w.toLowerCase().replace(/[^a-z]/g, ''))
  )) return false;
  const avgLen =
    words.reduce((sum, w) => sum + w.replace(/\./g, '').length, 0) /
    words.length;
  if (avgLen > 10) return false;
  return true;
}

export function detectSearchType(query) {
  const trimmed = (query || '').trim();

  if (trimmed.startsWith('10.') || trimmed.includes('doi.org/')) {
    const doi = trimmed.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
    return { type: 'doi', value: doi };
  }

  if (
    /^[Ww]\d+$/.test(trimmed) ||
    (trimmed.includes('openalex.org/') && /[Ww]\d+/.test(trimmed))
  ) {
    const match = trimmed.match(/([Ww]\d+)/);
    if (match) return { type: 'openalex_id', value: match[1] };
  }

  // User-typed quotes are a strong "do a phrase title search" signal.
  if (/^["'].*["']$/.test(trimmed)) return { type: 'title', value: trimmed };

  if (looksLikePersonName(trimmed)) {
    return { type: 'author_name', value: trimmed };
  }

  return { type: 'title', value: trimmed };
}

// Build the OR'd quoted-phrase filter value for a given ladder step.
// Returns the value (e.g. `"jane m smith" OR "smith jane m"`) or null if
// the typed query has no name tokens. The phrase set grows in steps 1-3;
// steps 4-5 re-fire the step-3 set with slop ~1 and ~2 respectively (see
// oxjob #240 PLAN.md "Phase 2 — Adaptive progressive-ladder rule").
//   step 1: <typed> + <last> <first> <middles...>    (comma-reversed)
//   step 2: + <first> <last> AND <last> <first>       (drop-middles, ≥3 toks)
//   step 3: + <first[0]> <last> AND <last> <first[0]> (first-initial form)
//   step 4: same phrase set, slop=1
//   step 5: same phrase set, slop=2
//
// Drop-middles was added 2026-05-25 after `jason r priem` returned only
// "J Priem" rows (step 3's first-initial form) instead of the obvious
// "Jason Priem" hits. Step 3 dropped middles AND substituted the first
// with its initial; step 2 needs the full-first / dropped-middles variant
// to keep the higher-specificity tier in the result set.
//
// The comma-reversed form moved from step 2 into step 1 (oxjob #2962,
// 2026-12-04). It is the same name in catalogue order ("Priem, Jason"),
// not a widening, and a phrase search for "jason priem" does not match
// a "Priem, Jason" byline. With it at step 2, a typed name whose step 1
// already reached COUNT_THRESHOLD (a namesake with many works) never
// searched the catalogue form at all, so the owner's own "Family, Given"
// works never came back. For a 2-token name step 2 now equals step 1
// and the ladder skips it.
export function buildLadderFilterValue(tokens, step) {
  if (!tokens.length) return null;
  const phrases = [];
  const seen = new Set();
  const push = p => {
    const k = p.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    phrases.push(p);
  };

  push(tokens.join(' '));

  if (tokens.length >= 2) {
    const last = tokens[tokens.length - 1];
    const rest = tokens.slice(0, -1);
    push([last, ...rest].join(' '));
  }

  if (step >= 2 && tokens.length >= 2) {
    const last = tokens[tokens.length - 1];
    const first = tokens[0];
    // Drop-middles: <first> <last> + reverse. Only meaningful when
    // there ARE middles to drop (≥3 tokens); for 2-token names the
    // typed phrase already IS <first> <last>.
    if (tokens.length >= 3) {
      push(`${first} ${last}`);
      push(`${last} ${first}`);
    }
  }

  if (step >= 3 && tokens.length >= 2 && tokens[0].length > 1) {
    const first0 = tokens[0][0];
    const last = tokens[tokens.length - 1];
    push(`${first0} ${last}`);
    push(`${last} ${first0}`);
  }

  const slop = step === 4 ? 1 : step === 5 ? 2 : 0;
  const suffix = slop > 0 ? `~${slop}` : '';
  return phrases.map(p => `"${p}"${suffix}`).join(' OR ');
}

export function givenMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length === 1 && b.startsWith(a)) return true;
  if (b.length === 1 && a.startsWith(b)) return true;
  return false;
}

export function authorshipMatches(authorship, qTokens) {
  const cand = nameTokens(
    authorship.raw_author_name || authorship.author?.display_name || ''
  );
  if (!cand.length) return false;
  if (qTokens[qTokens.length - 1] !== cand[cand.length - 1]) return false;
  if (qTokens.length === 1) return true;
  return givenMatch(qTokens[0], cand[0]);
}

// Returns the index of the authorship that matches the query name, or -1.
// Seats set aside by `setAsideSeats` (oxjob #4176) never match.
export function findMatchedAuthorship(work, queryName) {
  const q = nameTokens(queryName);
  if (!q.length || !work.authorships?.length) return -1;
  // Built only when a hit's middle names conflict: the name search runs
  // this over every byline of hundreds of works.
  let aside = null;
  for (let i = 0; i < work.authorships.length; i++) {
    const a = work.authorships[i];
    if (!authorshipMatches(a, q)) continue;
    if (!middlesConflict(q, nameTokens(authorshipName(a)))) return i;
    if (!aside) aside = setAsideSeats(work.authorships, q);
    if (!aside.has(i)) return i;
  }
  return -1;
}

// A co-author who shares the first given name and the family name passes
// the strict rule, which reads only those two words (oxjob #4176, ZD 31279):
// for "Md. Abdur Rahman" the first such seat on W7204055269 was his co-author
// "Md Arafatur Rahman", although the work also prints "Mohammed Abdur
// Rahman". A seat is set aside when its middle names conflict with the
// name's (both have some, and not one pair matches in full or as an
// initial) AND the work also prints a rival: another seat with the same
// family name and one of the name's middle names written out in full. The
// rival is what shows the conflict is two people, not two spellings of one
// ("Shakir"/"Shaker", "Fu Wah"/"F.W."), so without one nothing changes.
// Set-aside seats are skipped by the strict tiers (1 and 2) and by the tie
// breaks; the looser tiers still see them.
function middlesConflict(qT, cT) {
  const qm = qT.slice(1, -1);
  const cm = cT.slice(1, -1);
  if (!qm.length || !cm.length) return false;
  return !qm.some(q => cm.some(c => givenMatch(q, c)));
}

function setAsideSeats(auths, q) {
  const aside = new Set();
  const middles = q.slice(1, -1).filter(w => [...w].length >= 2);
  if (!middles.length) return aside;
  const family = q[q.length - 1];
  const cands = auths.map(a => nameTokens(authorshipName(a)));
  const isRival = c => c.length >= 2 && c[c.length - 1] === family &&
    c.slice(0, -1).some(w => middles.includes(w));
  if (!cands.some(isRival)) return aside;
  cands.forEach((c, i) => {
    if (!isRival(c) && tokensStrictMatch(q, c) && middlesConflict(q, c)) aside.add(i);
  });
  return aside;
}

export const MIN_TITLE_SEARCH_WORDS = 2;

// Build the search URLs the dialog should fire for a given text query.
// Title search ALWAYS fires for ≥2-token text queries; the name-ladder
// step-1 URL is returned only when `detectSearchType` classifies the
// query as a person name. Returns `{ titleUrl, ladderStep1Url,
// ladderTokens, detected }`; a null URL means "don't fire this leg."
// DOI / OpenAlex-ID detection is handled by the caller.
export function buildSearchUrls(query, authorShortId, apiBase) {
  const trimmed = (query || '').trim();
  const empty = {
    titleUrl: null, ladderStep1Url: null, ladderTokens: [], detected: null,
  };
  if (!trimmed) return empty;

  const detected = detectSearchType(trimmed);
  const tokenCount = trimmed.split(/\s+/).filter(Boolean).length;
  const exclude = authorShortId
    ? `,authorships.author.id:!${authorShortId}`
    : '';

  const titleUrl = tokenCount >= MIN_TITLE_SEARCH_WORDS
    ? `${apiBase}/works?filter=title.search:${encodeURIComponent(trimmed)}${exclude},type:!paratext&${everyWorkParam()}=true`
    : null;

  let ladderStep1Url = null;
  let ladderTokens = [];
  if (detected.type === 'author_name') {
    ladderTokens = nameTokens(trimmed);
    const v = buildLadderFilterValue(ladderTokens, 1);
    if (v) {
      ladderStep1Url = `${apiBase}/works?filter=raw_author_name.search:${encodeURIComponent(v)}${exclude},type:!paratext&${everyWorkParam()}=true`;
    }
  }

  return { titleUrl, ladderStep1Url, ladderTokens, detected };
}

// How many of the typed query's tokens appear as exact-equal tokens of
// the chosen authorship's normalized name. Initial-substituted matches
// (e.g. typed "Jason" vs cand "J") DO NOT count. Surname-match is still
// gated upstream by `findMatchedAuthorship`; this metric is what we
// sort by *within* the gated set.
//
// Walked examples for query "Jason Priem":
//   "Jason Priem"   → 2  (both full)
//   "Jason R Priem" → 2  (jason + priem full; r ignored)
//   "J Priem"       → 1  (priem full; j↔jason is initial sub, no credit)
//
// For query "Jason R Priem":
//   "Jason R Priem" → 3
//   "Jason Priem"   → 2  (no r in cand)
//   "J R Priem"     → 2  (r + priem full; j↔jason is initial sub)
//   "J Priem"       → 1
export function computeFullMatchCount(authorship, queryTokens) {
  const cand = nameTokens(
    authorship.raw_author_name || authorship.author?.display_name || ''
  );
  if (!cand.length || !queryTokens.length) return 0;
  const candSet = new Set(cand);
  let count = 0;
  for (const q of queryTokens) {
    if (candSet.has(q)) count++;
  }
  return count;
}

// True if any authorship on the work points to the profile owner's
// canonical OpenAlex author id. Used to surface "already on your
// profile" rows in dim style (Phase 3) without dropping them — so the
// user can see what's already attributed and we don't silently hide
// the legitimate top-cited paper from view.
export function isAlreadyOnProfile(work, authorShortId) {
  if (!authorShortId || !work.authorships?.length) return false;
  const target = authorShortId.toUpperCase();
  return work.authorships.some(a => {
    const aid = (a.author?.id || '')
      .replace('https://openalex.org/', '')
      .toUpperCase();
    return aid === target;
  });
}

// True if the authorship sits on an author profile other than the
// owner's. A seat on no profile, or on the owner's own, is false. Drives
// the name-query sort's second key (oxjob #2962).
export function isSeatOnOtherProfile(authorship, authorShortId) {
  const aid = (authorship?.author?.id || '')
    .replace('https://openalex.org/', '')
    .toUpperCase();
  if (!aid) return false;
  return aid !== (authorShortId || '').toUpperCase();
}

// Keep the first row for each work id, in order. The pre-fetch pages
// overlap the leg's page 1, which was fetched on its own (oxjob #2962).
export function dedupeWorksById(works) {
  const seen = new Set();
  const out = [];
  for (const w of works || []) {
    if (!w?.id || seen.has(w.id)) continue;
    seen.add(w.id);
    out.push(w);
  }
  return out;
}

// Merge name-leg + title-leg results into a single sorted stream.
// Name rows are deduped first (priority) — if the same work id appears
// in both legs, the name-source row wins, since the name path went
// through the #187 surname+given gate while the title path uses a
// best-effort authorship pick. After dedup, the merged stream is sorted
// ONCE by `makeResultComparator(detectedType)`. Phase 3's "no re-sort
// during scroll" invariant follows from the fact that this function
// produces the final order; "load more" is a pure client reveal.
export function mergeSortPreflight(nameRows, titleRows, detectedType) {
  const seen = new Set();
  const merged = [];
  for (const w of nameRows) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    merged.push(w);
  }
  for (const w of titleRows) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    merged.push(w);
  }
  merged.sort(makeResultComparator(detectedType));
  return merged;
}

// Build the row-sort comparator the dialog uses post-prefetch. One
// merged stream, sorted ONCE — scroll never re-orders rows ("load more"
// is a pure client reveal). Sort key:
//   1. For name-typed queries: _fullMatchCount desc (specificity —
//      "Jason Priem" beats "J Priem" beats "Jay Priem")
//      For title-typed queries: _relevanceScore desc (API relevance)
//   2. cited_by_count desc     — within a tier, highly-cited rises
//
// For name-typed queries a third key sits between the two (oxjob #2962,
// 2026-12-04): within a match tier, a row whose matched seat is on no
// author profile (or on the owner's) comes before a row whose seat is on
// another profile (`_seatOnOtherProfile`). The owner is here to add works
// that sit on no profile; a busy namesake's works sit on the namesake's
// profile and used to fill the top of the list.
//
// `_alreadyOnProfile` is INTENTIONALLY NOT a sort key — it's a visual
// flag only (dim + "Already on your profile" badge). This matches
// Google Scholar UX: already-on-profile rows interleave with not-on-
// profile rows by relevance, not anchored to the bottom. (oxjob #240
// 2026-05-25 follow-up: the bottom-anchor version surprised users
// because their top-cited papers — usually already on profile — fell
// below low-cited variants they didn't recognize.)
export function makeResultComparator(detectedType) {
  return (a, b) => {
    if (detectedType === 'author_name') {
      if ((b._fullMatchCount || 0) !== (a._fullMatchCount || 0)) {
        return (b._fullMatchCount || 0) - (a._fullMatchCount || 0);
      }
      if (!!a._seatOnOtherProfile !== !!b._seatOnOtherProfile) {
        return a._seatOnOtherProfile ? 1 : -1;
      }
    } else if ((b._relevanceScore || 0) !== (a._relevanceScore || 0)) {
      return (b._relevanceScore || 0) - (a._relevanceScore || 0);
    }
    return (b.cited_by_count || 0) - (a.cited_by_count || 0);
  };
}

// ---------------------------------------------------------------------------
// Cascading authorship matcher (oxjob #882).
//
// Why: when a claimant adds a work by title/DOI/ID and the strict matcher
// above can't find them in the author list, AddWorksSearch.vue used to fall
// back to authorships[0] — silently attaching the claimant to the FIRST
// author and hijacking an innocent co-author's authorship (~420 organic
// cases since May 2026; CNRS-076/077 incident). The cascade tries
// progressively looser name rules, but accepts a looser rule's answer ONLY
// when it identifies exactly ONE authorship. If a loose tier matches 2+
// slots the answer is ambiguous and we refuse (-1) — never guess.
//
// Tiers (strict → loose):
//   1. The exact rule `findMatchedAuthorship` applies today (first hit wins
//      — bit-compatible with historical good matches).
//   2. Comma-order variants: `nameTokens` assumes a comma means
//      "Family, Given" and flips; bylines like "Laureline, Lemoine," are
//      actually "Given, Family," so try BOTH interpretations of both the
//      query and the candidate under the strict rule.
//   3. Initials, position-free: the query's family token must equal SOME
//      candidate token, and every query given token must full- or
//      initial-match a distinct remaining candidate token (candidate-side
//      extra tokens — middle names — are fine; a surname-only candidate
//      passes).
//   4. Any-token overlap: some full (length ≥2) token shared between the
//      two names.
// Tiers 2-4 are uniqueness-gated. No tier matches → -1 (caller must
// refuse to attach, NOT default to slot 0).

// Both plausible token interpretations of a name: comma-flipped (the
// `nameTokens` default, "Family, Given") and literal order (comma treated
// as noise, for "Given, Family," bylines). Deduped; [] for empty input.
export function nameTokenVariants(name) {
  const flipped = nameTokens(name);
  const literal = nameTokens((name || '').replace(/,/g, ' '));
  const out = [];
  if (flipped.length) out.push(flipped);
  if (literal.length && literal.join(' ') !== flipped.join(' ')) {
    out.push(literal);
  }
  return out;
}

// The strict rule of `authorshipMatches`, expressed over token arrays so
// it can be applied to any ordering variant pair.
function tokensStrictMatch(qT, cT, given = givenMatch) {
  if (!qT.length || !cT.length) return false;
  if (qT[qT.length - 1] !== cT[cT.length - 1]) return false;
  if (qT.length === 1) return true;
  return given(qT[0], cT[0]);
}

// Tier-3 rule. Position-free within the candidate: the query surname
// (last token) must appear verbatim among the candidate tokens; each
// remaining query token must full- or initial-match a DISTINCT remaining
// candidate token. A candidate reduced to only the surname passes (e.g.
// byline "Lemoine"). Extra unmatched candidate tokens are allowed.
function tokensInitialsMatch(qT, cT, given = givenMatch) {
  if (!qT.length || !cT.length) return false;
  const surname = qT[qT.length - 1];
  const si = cT.indexOf(surname);
  if (si < 0) return false;
  const rest = cT.slice(0, si).concat(cT.slice(si + 1));
  const givens = qT.slice(0, -1);
  if (!givens.length || !rest.length) return true;
  const used = new Array(rest.length).fill(false);
  for (const g of givens) {
    let found = -1;
    for (let i = 0; i < rest.length; i++) {
      if (!used[i] && given(g, rest[i])) { found = i; break; }
    }
    if (found < 0) return false;
    used[found] = true;
  }
  return true;
}

// Tier-4 rule: any shared full token (length ≥2 — single letters collide
// on initials far too easily to identify a person).
function tokensOverlapMatch(qT, cT) {
  const cSet = new Set(cT);
  return qT.some(t => t.length >= 2 && cSet.has(t));
}

// Returns the index of the ONE authorship the cascade confidently
// identifies as `queryName`, or -1 (no confident match / ambiguous).
export function findMatchedAuthorshipCascade(work, queryName, opts) {
  return findMatchedAuthorshipCascadeDetail(work, queryName, opts).idx;
}

// The seat a name-search row claims (oxjob #3890, ZD 30837). The name
// leg finds works by the TYPED name and `findMatchedAuthorship` /
// `findNameRowMatch` pick the typed name's seat (`typedIdx`). An owner
// whose own name is too common to search may type a co-author's name
// instead: their joint papers come back, each on the co-author's seat, and
// the claim moved the CO-AUTHOR's seat onto the owner's profile while the
// owner's own seat stayed blank. #882's cascade guarded the title and DOI
// paths only. Now, when the cascade on the profile's name picks ONE other
// seat by a strict rule (tiers 1-3, never the any-word overlap of tier 4)
// and the typed seat doesn't carry the profile's family name, that other
// seat is the owner's and the row claims it. Everything else keeps the
// typed seat as before (the cascade agrees, can't tell, or the typed seat
// is a form of the owner's own name: "Jones Jr.", a Latin and a Cyrillic
// copy of one byline). Measured on the 10,707 organic claims of 1-23 Dec
// 2026: moves 15 claims of 7 owners, each from a co-author's seat to the
// owner's printed name; keeps every other claim.
//
// Only the display name is read, never the profile's other names: those
// include the names of seats claimed onto it, wrong ones too, and could move
// an owner searching a former name onto a co-author's seat.
export function ownerSeatForNameRow(work, typedIdx, profileName) {
  if (typedIdx < 0 || !(profileName || '').trim()) return typedIdx;
  const d = findMatchedAuthorshipCascadeDetail(work, profileName);
  // Nor the Arabic-script skeleton rule (oxjob #4530): it is looser than
  // tiers 1-3 and only decides a DOI, ID or title lookup.
  if (d.idx < 0 || d.idx === typedIdx || d.tier === 4 || d.via === 'arabic') return typedIdx;
  const typedName = authorshipName(work.authorships[typedIdx]);
  if (carriesFamilyName(typedName, profileName)) return typedIdx;
  return d.idx;
}

// Does `seatName` hold the family name `profileName` ends with (any word
// of the seat, compared as spelling keys so a Cyrillic profile name meets
// its Latin byline; for a non-Latin name the first word counts too, as
// `spellingVariants` reads it family-first)?
function carriesFamilyName(seatName, profileName) {
  const family = new Set();
  for (const list of spellingVariants(profileName)) {
    const k = list[list.length - 1];
    if (k && [...k].length >= 2) family.add(k);
  }
  return spellingVariants(seatName).some(list => list.some(k => family.has(k)));
}

// Same as `findMatchedAuthorshipCascade`, but also reports WHICH tier
// decided: `{ idx, tier, candidateIdxs }` where tier is 1-4 for a match,
// 'ambiguous' when a loose tier found 2+ slots (refused), and 'none'
// when nothing matched. `candidateIdxs` lists the matching slots: the
// single winner for tiers 1-4, ALL tied slots for 'ambiguous' (so a
// caller with a manual-pick UI — the CV-upload path — can offer exactly
// those), and [] for 'none'. Also used by #882 corpus-audit tooling.
//
// Order of the rules (oxjob #1562 added the `via` ones):
//   1-3. The #882 strict, comma-order and initials tiers on the names as
//        written.
//   2-3, via 'spelling'. The same strict and initials rules across
//        scripts: a name and a byline of which at least one is not in
//        Latin letters are compared as romanized `spellingKey`s, with
//        initials split ("I.A." -> "i a") and, for non-Latin names, the
//        family name tried first or last. This is what lets "A. S.
//        Ivanova" find "Иванова Анна Сергеевна". Two Latin names are never
//        compared this way (the key would merge Liu and Lu).
//   2-3, via 'hyphens'. The strict and initials rules again, with a hyphen
//        read as a word break on both sides (oxjob #4176): "E. Martínez-
//        Laorden" meets "Elena Martínez Laorden". Before the overlap, so a
//        co-author who shares one word of a compound family name ("María-
//        Luisa Laorden") can't win.
//   4.   The #882 any-token overlap on the names as written. It comes after
//        the spelling tiers so that a shared given name in one script can't
//        win over a full match in another.
//   then, via 'alternatives': the profile's other names
//        (`opts.alternatives`, its display_name_alternatives), only if
//        everything above found nothing. Each tier is tried across all of
//        them (strict, initials, then the two spelling tiers; never the
//        overlap; one-word Latin names skipped) and the first tier that
//        hits decides: one slot or refuse. This covers scripts with no
//        romanization here (Chinese, Japanese, Arabic...) and name changes.
// Every tier after the first is uniqueness-gated. An ambiguous answer is a
// refusal, never handed to a later rule, with one exception (oxjob #2892):
// a tie at tier 4 may be broken by the profile's other names, when they
// pick exactly one of the tied slots (`overlapTieBreak`; oxjob #4176 added
// a tied seat that prints one of those names word for word). The strict
// tiers and the tie breaks skip a seat whose middle names conflict with the
// name's when the work prints a rival seat (`setAsideSeats`, oxjob #4176).
export function findMatchedAuthorshipCascadeDetail(work, queryName, opts) {
  const { alternatives = [] } = opts || {};
  const auths = work.authorships || [];
  const qVariants = nameTokenVariants(queryName);
  if (!auths.length || !qVariants.length) return noMatch();

  // Tier 1 — today's strict rule, first hit wins.
  const strictIdx = findMatchedAuthorship(work, queryName);
  if (strictIdx >= 0) return { idx: strictIdx, tier: 1, candidateIdxs: [strictIdx] };

  const names = auths.map(authorshipName);
  const candVariants = names.map(nameTokenVariants);
  const cross = crossScriptKeys(names);
  const qKeys = cross.keysFor(queryName);
  const aside = setAsideSeats(auths, nameTokens(queryName));
  // The 'hyphens' tiers try a pair only when the name or the seat has a
  // hyphen: without one on either side they are tiers 2-3, which found
  // nothing. The seats are split only if those tiers are reached.
  const qSplit = hyphenVariants(queryName);
  let candSplit = null;
  const hyphenPair = (i, rule, firstOnly) => {
    candSplit = candSplit || names.map(hyphenVariants);
    if (!qSplit && !candSplit[i]) return false;
    const cs = candSplit[i] || candVariants[i];
    return pairs(qSplit || qVariants, firstOnly ? cs.slice(0, 1) : cs, rule);
  };

  const r = runGatedTiers(names.length, [
    // Tier 2 — strict rule over every (query, candidate) ordering pair.
    { tier: 2, pred: i => !aside.has(i) &&
      pairs(qVariants, candVariants[i], tokensStrictMatch) },
    // Tier 3 — initials, position-free (token multiset; ordering variant
    // of the candidate is irrelevant, so use the first).
    { tier: 3, pred: i => candVariants[i].length > 0 &&
      pairs(qVariants, [candVariants[i][0]], tokensInitialsMatch) },
    ...spellingTiers(qKeys, cross),
    // Tiers 2-3 via 'hyphens' (oxjob #4176): `nameTokens` deletes a hyphen,
    // so "E. Martínez-Laorden" reads as one family name "martinezlaorden"
    // and fails every rule above; the overlap then picked the co-author
    // "María-Luisa Laorden", who shares the word "laorden".
    { tier: 2, via: 'hyphens', pred: i => !aside.has(i) &&
      hyphenPair(i, tokensStrictMatch) },
    { tier: 3, via: 'hyphens', pred: i =>
      hyphenPair(i, tokensInitialsMatch, true) },
    // Tier 4 — any full-token overlap (both sides order-free).
    { tier: 4, pred: i => candVariants[i].length > 0 &&
      tokensOverlapMatch(qVariants[0], candVariants[i][0]) },
  ]);
  if (r) {
    if (r.tier === 4 && r.hits.length >= 2) {
      return overlapTieBreak(r, alternatives, queryName, candVariants, aside);
    }
    return verdict(r);
  }

  const alt = alternativesVerdict(alternatives, queryName, candVariants, cross);
  if (alt.tier !== 'none') return alt;
  return arabicScriptVerdict(names, queryName, alternatives);
}

// The last rule (oxjob #4530, ZD 31536): a seat printed in the Arabic script
// (Arabic, Urdu, Persian) for a profile whose names are all in Latin
// letters. A claimed owner whose paper prints "سیدہ شمائلہ رباب" could not
// add it to "Syeda Shumaila Rubab Rizvi": no rule above reads that script
// (#1562's romanizations cover Cyrillic and Greek), and the profile carries
// no Arabic-script name. Runs only when everything above found nothing, and
// only for a Latin name. Words compare by consonant skeleton
// (`arabicSkeleton`, `latinSkeleton`): every word of the seat, in order,
// must be a word of the display name or of one of the profile's Latin
// names that share its family name or two of its words, with at least two
// words of two or more consonants (a seat may leave words out, as this one leaves out
// "Rizvi"). The seat must be the only one that fits; two or more is a
// refusal with the tied slots.
function arabicScriptVerdict(names, queryName, alternatives) {
  if (hasNonLatinLetters(queryName)) return noMatch();
  // Each reading of a Latin name, hyphens also read as word breaks
  // ("Salami-Kalajahi"), as word parts; words without a consonant drop out.
  const skeletons = n => nameTokenVariants(n).concat(hyphenVariants(n) || [])
    .map(t => t.map(latinSkeleton).filter(Boolean))
    .filter(sk => sk.filter(w => skeletonConsonants(w) >= 2).length >= 2);
  const own = skeletons(queryName);
  // Only the profile's other names that share the display name's family
  // name or two of its words: an alternative can be a co-author's name
  // picked up from a wrong work ("Ali Reza Alizadeh" on "Abouzar Najafi").
  const same = (a, b) => skeletonConsonants(a) >= 2 && a.cons === b.cons;
  const shares = sk => own.some(o => sk.some(w => same(w, o[o.length - 1])) ||
    sk.filter(w => o.some(x => same(w, x))).length >= 2);
  const readings = own.concat((alternatives || [])
    .filter(n => n && !hasNonLatinLetters(n))
    .flatMap(skeletons)
    .filter(shares));
  if (!readings.length) return noMatch();
  const hits = [];
  names.forEach((name, i) => {
    if (!hasArabicLetters(name) || /\p{Script=Latin}/u.test(name)) return;
    const seat = nameTokens(name).map(arabicSkeleton);
    if (seat.some(w => !w)) return;
    if (readings.some(r => skeletonWithinName(seat, r))) hits.push(i);
  });
  if (!hits.length) return noMatch();
  return verdict({ hits, tier: 3, via: 'arabic' });
}

// Every seat word, in order, is a distinct later word of the name; two or
// more of them have two or more consonants.
function skeletonWithinName(seat, name) {
  if (seat.length < 2) return false;
  let j = 0;
  let full = 0;
  for (const w of seat) {
    while (j < name.length && !skeletonsMatch(w, name[j])) j++;
    if (j >= name.length) return false;
    if (skeletonConsonants(w) >= 2) full++;
    j++;
  }
  return full >= 2;
}

// A tie at the any-token overlap (tier 4), the loosest rule, may be broken
// by the profile's other names (oxjob #2892). A long name shares words with
// co-authors: "Ana Costa de Almeida" overlaps both "Ana Costa" and "Rui de
// Almeida", and the refusal used to stop there although the profile also
// carries "Ana Costa". Only the profile's shorter forms of its own name may
// break the tie: an alternative of two or more words, every one of them a
// word of the display name, the first written out ("Ana Costa", "Costa,
// Ana"; not "A. Costa"). Other alternatives can be other people's names on a
// profile that holds a wrong work ("Rui Santos" on a "Ana Santos" profile),
// and in a tie they would pick that co-author. Only the strict rule runs
// (family name last, first given name or its initial), over every slot: the
// position-free initials rule finds "Ali Salim" inside "Dawood Ali Salim
// Dawood". Its answer is taken only when it is ONE slot and that slot is one
// of the tied ones. Anything else keeps the overlap's refusal and its tied
// slots.
function overlapTieBreak(r, alternatives, queryName, candVariants, aside = new Set()) {
  const own = new Set(nameTokens(queryName));
  const forms = (alternatives || [])
    .filter(a => {
      const t = nameTokens(a || '');
      return t.length >= 2 && [...t[0]].length >= 2 && t.every(w => own.has(w));
    })
    .flatMap(a => nameTokenVariants(a).filter(v => usableAltReading(v, false)));
  const hits = [];
  for (let i = 0; i < candVariants.length; i++) {
    if (aside.has(i)) continue;
    if (pairs(forms, candVariants[i], tokensStrictMatch)) hits.push(i);
  }
  if (hits.length === 1 && r.hits.includes(hits[0])) {
    return { idx: hits[0], tier: 1, candidateIdxs: hits, via: 'alternatives' };
  }
  if (!hits.length) {
    const exact = exactAlternativeSeats(alternatives, queryName, candVariants)
      .filter(i => !aside.has(i));
    if (exact.length === 1 && r.hits.includes(exact[0])) {
      return { idx: exact[0], tier: 1, candidateIdxs: exact, via: 'alternatives' };
    }
  }
  return verdict(r);
}

// When the shorter forms find no tied seat, a tied seat may still print,
// word for word, a name the profile carries (oxjob #4176, ZD 31279): "Md.
// Abdur Rahman"'s profile holds "Mohamed Abdur Rahman", and his work prints
// exactly that beside "Md Hasanul Ferdaus" and "Md Sawkat Ali", who tie with
// it on "md". Only names that are the display name's own person by their
// words may do it: two or more words, the first written out, the same family
// name (last word) and at least one other word of three or more letters in
// common with the display name. That keeps out a co-author's name the
// profile picked up from a wrong work ("Rui Santos" on an "Ana Santos"
// profile shares only the family name). The seat must equal the name, not
// just fit it, and be the only one that does.
function exactAlternativeSeats(alternatives, queryName, candVariants) {
  const own = nameTokens(queryName);
  if (own.length < 2) return [];
  const family = own[own.length - 1];
  const givens = new Set(own.slice(0, -1).filter(w => [...w].length >= 3));
  const forms = new Set();
  for (const a of alternatives || []) {
    for (const t of nameTokenVariants(a || '')) {
      if (t.length < 2 || [...t[0]].length < 2) continue;
      if (t[t.length - 1] !== family) continue;
      if (!t.slice(0, -1).some(w => givens.has(w))) continue;
      forms.add(t.join(' '));
    }
  }
  if (!forms.size) return [];
  const hits = [];
  for (let i = 0; i < candVariants.length; i++) {
    if (candVariants[i].some(c => forms.has(c.join(' ')))) hits.push(i);
  }
  return hits;
}

// The token readings of a name with every hyphen (and the other dashes
// bylines print: U+2010-2014, minus, full-width) read as a word break:
// "Martínez-Laorden, E." -> ["e", "martinez", "laorden"]. null when the name
// has none.
const HYPHEN_CHARS = '\\-\u2010-\u2014\u2212\uff0d';
const HAS_HYPHEN_RE = new RegExp(`[${HYPHEN_CHARS}]`);
const HYPHENS_RE = new RegExp(`[${HYPHEN_CHARS}]`, 'g');
function hyphenVariants(name) {
  if (!HAS_HYPHEN_RE.test(name || '')) return null;
  const v = nameTokenVariants(name.replace(HYPHENS_RE, ' '));
  return v.length ? v : null;
}

function noMatch() {
  return { idx: -1, tier: 'none', candidateIdxs: [] };
}

function authorshipName(a) {
  return a.raw_author_name || a.author?.display_name || '';
}

function pairs(qs, cs, rule) {
  return qs.some(q => cs.some(c => rule(q, c)));
}

// Run uniqueness-gated tiers in order. Returns the first tier that hit
// anything as `{ hits, tier, via }` (1 hit = match, 2+ = ambiguous), or
// null.
function runGatedTiers(n, tiers) {
  for (const { tier, via, pred } of tiers) {
    const hits = [];
    for (let i = 0; i < n; i++) {
      if (pred(i)) hits.push(i);
    }
    if (hits.length) return { hits, tier, via };
  }
  return null;
}

// 2+ hits at a loose tier: the tier can't tell WHICH slot is the
// claimant, and every looser tier is a superset — refuse outright, but
// hand back the tied slots for callers with a manual-pick UI. `via`
// (#1562's rules only) names the rule that decided.
function verdict({ hits, tier, via }) {
  const v = hits.length >= 2
    ? { idx: -1, tier: 'ambiguous', candidateIdxs: hits }
    : { idx: hits[0], tier, candidateIdxs: hits };
  return via ? { ...v, via } : v;
}

// Spelling keys of a work's bylines, computed only where a cross-script
// comparison can use them: every byline when the name being matched is
// non-Latin, else only the non-Latin bylines. A Latin owner looking at a
// Latin-only work pays nothing here.
function crossScriptKeys(names) {
  const nonLatin = names.map(hasNonLatinLetters);
  const all = [];
  const some = names.map((n, i) => (nonLatin[i] ? spellingVariants(n) : []));
  return {
    n: names.length,
    keysFor(name) {
      const latin = !hasNonLatinLetters(name);
      if (latin && !nonLatin.some(Boolean)) return null;
      return { keys: spellingVariants(name), latin };
    },
    cand(i, latinQuery) {
      if (latinQuery) return some[i];
      if (!all[i]) all[i] = spellingVariants(names[i]);
      return all[i];
    },
  };
}

// The strict and initials rules over spelling keys, across scripts only.
function spellingTiers(q, cross) {
  if (!q) return [];
  const c = i => cross.cand(i, q.latin);
  return [
    { tier: 2, via: 'spelling', pred: i => pairs(q.keys, c(i), tokensStrictMatchLoose) },
    { tier: 3, via: 'spelling', pred: i => pairs(q.keys, c(i), tokensInitialsMatchLoose) },
  ];
}

// A reading of an alternative name the matcher may use: its family name
// (last token) is not a lone initial ("Poedts, S." read literally would
// make "s" the family name and match any "S. P. Ahlen"), and it is not a
// lone Latin word ("Smith" names half the field; a one-word name in
// another script, "张伟", is usually a full name).
function usableAltReading(tokens, nonLatin) {
  const family = tokens[tokens.length - 1] || '';
  if ([...family].length < 2) return false;
  return tokens.length >= 2 || nonLatin;
}

// The profile's other names: tier by tier across all of them, the first
// tier with any hit decides, one slot or refuse.
function alternativesVerdict(alternatives, queryName, candVariants, cross) {
  const self = foldName(queryName).trim();
  const alts = [...new Set(alternatives || [])]
    .filter(a => a && foldName(a).trim() !== self)
    .map(a => {
      const nonLatin = hasNonLatinLetters(a);
      const q = cross.keysFor(a);
      return {
        script: nameTokenVariants(a).filter(v => usableAltReading(v, nonLatin)),
        q: q && { ...q, keys: q.keys.filter(v => usableAltReading(v, nonLatin)) },
      };
    })
    .filter(a => a.script.length);
  if (!alts.length) return noMatch();
  const levels = [
    { tier: 1, pred: (a, i) => pairs(a.script, candVariants[i], tokensStrictMatch) },
    { tier: 3, pred: (a, i) => pairs(a.script, candVariants[i], tokensInitialsMatch) },
    ...[2, 3].map(tier => ({
      tier,
      pred: (a, i) => !!a.q && pairs(a.q.keys, cross.cand(i, a.q.latin),
        tier === 2 ? tokensStrictMatchLoose : tokensInitialsMatchLoose),
    })),
  ];
  for (const { tier, pred } of levels) {
    const union = new Set();
    for (const a of alts) {
      for (let i = 0; i < cross.n; i++) {
        if (pred(a, i)) union.add(i);
      }
    }
    if (union.size) {
      const hits = [...union].sort((x, y) => x - y);
      return verdict({ hits, tier, via: 'alternatives' });
    }
  }
  return noMatch();
}

// ---------------------------------------------------------------------------
// Spelling-insensitive name variants (oxjob #1562).

// Co-authors and the profile's own names repeat across every work in a
// search, so variants are memoized. shortcut: cleared wholesale past
// 20K names; a real LRU only if dialogs ever see far more distinct names.
const spellingMemo = new Map();

// Every token list a name can be read as, reduced to spelling keys:
// both comma readings, every romanization (one scheme per variant, since
// a real byline uses one scheme throughout), and for names written in a
// non-Latin script also the first token moved last (Russian, Chinese and
// other bylines often put the family name first: "Иванова Анна
// Сергеевна"). Initials joined by dots are split first.
export function spellingVariants(name) {
  const key = name || '';
  let v = spellingMemo.get(key);
  if (v) return v;
  const nonLatin = hasNonLatinLetters(key);
  const lists = [];
  for (const toks of nameTokenVariants(key.replace(/\./g, '. '))) {
    const perToken = toks.map(romanizations);
    const schemes = Math.max(...perToken.map(r => r.length));
    for (let s = 0; s < schemes; s++) {
      const keys = perToken
        .map(r => spellingKey(r[Math.min(s, r.length - 1)]))
        .filter(Boolean);
      lists.push(keys);
      if (nonLatin && keys.length >= 2) lists.push([...keys.slice(1), keys[0]]);
    }
  }
  v = [...new Map(lists.filter(l => l.length).map(l => [l.join(' '), l])).values()];
  if (spellingMemo.size > 20000) spellingMemo.clear();
  spellingMemo.set(key, v);
  return v;
}

// An initial is one letter of a key, or one of the two-letter keys a
// single letter romanizes to: Ю/Yu -> "iu", Я/Ya -> "ia", Ξ/X -> "ks",
// Ψ -> "ps". Never a two-letter name like "Al" or "Bo".
const TWO_LETTER_INITIALS = new Set(['iu', 'ia', 'ks', 'ps']);
const isInitialKey = t => t.length === 1 || TWO_LETTER_INITIALS.has(t);

function givenMatchLoose(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (isInitialKey(a) && a.length < b.length && b.startsWith(a)) return true;
  if (isInitialKey(b) && b.length < a.length && a.startsWith(b)) return true;
  return false;
}

const tokensStrictMatchLoose = (q, c) => tokensStrictMatch(q, c, givenMatchLoose);
const tokensInitialsMatchLoose = (q, c) => tokensInitialsMatch(q, c, givenMatchLoose);

// ---------------------------------------------------------------------------
// Name-search gate for a name typed in a non-Latin script (oxjob #1562).
//
// The #187 strict rule reads the last word as the family name. Russian
// full names put the family name first and the patronymic last, so that
// rule would let a typed "Иванова Анна Сергеевна" (a made-up name) accept
// any "Иванова <anyone> Сергеевна". Here word order says nothing: every
// word of the byline must be one of the typed words, in full or as its
// initial, with at least one full word in common; the byline may leave
// typed words out ("Иванова А.С."). Compared as written and, across scripts, as spelling
// keys. Returns the one matching slot, or -1 (none, or more than one).
export function findNameRowMatch(work, queryName) {
  const q = nameTokens((queryName || '').replace(/\./g, '. '));
  const qKeys = spellingVariants(queryName);
  const hits = [];
  (work.authorships || []).forEach((a, i) => {
    const name = authorshipName(a);
    const c = nameTokens(name.replace(/\./g, '. '));
    if (bylineWithinName(c, q, givenMatch) ||
      pairs(qKeys, spellingVariants(name), (qk, ck) => bylineWithinName(ck, qk, givenMatchLoose))) {
      hits.push(i);
    }
  });
  return hits.length === 1 ? hits[0] : -1;
}

// Each byline word pairs with a distinct typed word (full words first,
// then initials); at least one pair is a full word of 2+ letters; a
// one-word byline only answers a one-word name. Repeated byline words
// count once: some records give the name twice, in two scripts.
function bylineWithinName(bylineWords, typed, given) {
  const byline = [...new Set(bylineWords)];
  if (!byline.length || !typed.length) return false;
  if (byline.length === 1 && typed.length > 1) return false;
  const used = new Array(typed.length).fill(false);
  let full = 0;
  const rest = [];
  for (const b of byline) {
    const j = typed.findIndex((t, k) => !used[k] && t === b);
    if (j < 0) { rest.push(b); continue; }
    used[j] = true;
    if ([...b].length >= 2) full++;
  }
  for (const b of rest) {
    const j = typed.findIndex((t, k) => !used[k] && given(t, b));
    if (j < 0) return false;
    used[j] = true;
  }
  return full > 0;
}

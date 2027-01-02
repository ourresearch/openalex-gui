import { describe, it, expect, vi } from 'vitest';
import {
  nameTokens,
  looksLikePersonName,
  detectSearchType,
  buildLadderFilterValue,
  givenMatch,
  authorshipMatches,
  findMatchedAuthorship,
  buildSearchUrls,
  computeFullMatchCount,
  isAlreadyOnProfile,
  makeResultComparator,
  mergeSortPreflight,
  isSeatOnOtherProfile,
  dedupeWorksById,
  ownerSeatForNameRow,
} from '../components/AuthorCuration/addWorksSearch.helpers.js';

// What the site asks before the 9 Feb 2027 merge; after it: worksMerge.test.js (oxjob #1437).
vi.mock('@/mergedWorks.mjs', () => ({ WORKS_MERGED: false, WORKS_TOTAL_WORDS: '' }));

// Helpers — synth fixtures shaped like the real /works API response.
function mkAuthorship(name) {
  return { raw_author_name: name, author: { display_name: name } };
}
function mkWork(...names) {
  return { id: 'W' + names.join('_'), authorships: names.map(mkAuthorship) };
}

describe('nameTokens', () => {
  it('lowercases, strips punctuation, splits on whitespace', () => {
    expect(nameTokens('Jason Priem')).toEqual(['jason', 'priem']);
    expect(nameTokens('J. Priem')).toEqual(['j', 'priem']);
    expect(nameTokens('Richard J. Priem')).toEqual(['richard', 'j', 'priem']);
  });

  it('NFD-strips diacritics', () => {
    expect(nameTokens('Vincent Larivière')).toEqual(['vincent', 'lariviere']);
    expect(nameTokens('Erdős')).toEqual(['erdos']);
  });

  it('handles comma-flipped names', () => {
    expect(nameTokens('Priem, Jason')).toEqual(['jason', 'priem']);
    expect(nameTokens('Heidmann, M. F.')).toEqual(['m', 'f', 'heidmann']);
  });

  it('returns empty for empty/garbage input', () => {
    expect(nameTokens('')).toEqual([]);
    expect(nameTokens(null)).toEqual([]);
    expect(nameTokens(undefined)).toEqual([]);
  });
});

describe('looksLikePersonName', () => {
  it('accepts plausible 2-4 word names', () => {
    expect(looksLikePersonName('Jason Priem')).toBe(true);
    expect(looksLikePersonName('Vincent Larivière')).toBe(true);
    expect(looksLikePersonName('Jane M Smith')).toBe(true);
    expect(looksLikePersonName('Maria del Carmen Garcia')).toBe(true);
  });

  it('rejects single-word and very-long queries', () => {
    expect(looksLikePersonName('Priem')).toBe(false);
    expect(looksLikePersonName('Jason Robert Priem-Smith Jr Esquire')).toBe(false);
  });

  it('rejects queries with digits or sentence punctuation', () => {
    expect(looksLikePersonName('Smith et al 2024')).toBe(false);
    expect(looksLikePersonName('What about X: a survey')).toBe(false);
  });

  // BUG 1 regression (oxjob #240, 2026-05-25):
  // "the state of oa" passed the 4-short-word heuristic, was classified
  // as a person name, fired the name ladder, and step 3's first-initial
  // form `"t oa"` matched garbage. Real names never contain "the"/"of"/etc.
  it('rejects queries containing English stopwords', () => {
    expect(looksLikePersonName('the state of oa')).toBe(false);
    expect(looksLikePersonName('a study of trees')).toBe(false);
    expect(looksLikePersonName('research on cells')).toBe(false);
    expect(looksLikePersonName('In Search Of')).toBe(false);
    expect(looksLikePersonName('Born in Texas')).toBe(false);
  });
});

describe('detectSearchType', () => {
  it('detects DOIs', () => {
    expect(detectSearchType('10.1234/abcd').type).toBe('doi');
    expect(detectSearchType('https://doi.org/10.1234/abcd').type).toBe('doi');
  });

  it('detects OpenAlex work IDs', () => {
    expect(detectSearchType('W12345').type).toBe('openalex_id');
    expect(detectSearchType('https://openalex.org/W12345').type).toBe('openalex_id');
  });

  it('classifies plausible names as author_name', () => {
    expect(detectSearchType('Jason Priem').type).toBe('author_name');
    expect(detectSearchType('Jane Smith').type).toBe('author_name');
  });

  // BUG 1 regression: title-like queries with stopwords must NOT be routed
  // to the name ladder.
  it('classifies stopword-containing queries as title', () => {
    expect(detectSearchType('the state of oa').type).toBe('title');
    expect(detectSearchType('on the origin of species').type).toBe('title');
  });

  // Quotes around the entire query = user wants phrase title search.
  it('treats fully-quoted queries as title', () => {
    expect(detectSearchType('"the state of oa"').type).toBe('title');
    expect(detectSearchType("'jane smith biography'").type).toBe('title');
  });
});

describe('buildLadderFilterValue', () => {
  // oxjob #2962 (2026-12-04): the comma-reversed (catalogue) form is part
  // of step 1. A phrase search for "jason priem" doesn't match a
  // "Priem, Jason" byline, and when step 1 alone reached COUNT_THRESHOLD
  // (a namesake with many works) the ladder stopped before step 2, so
  // the owner's "Family, Given" works were never searched.
  it('step 1 emits the typed phrase and its comma-reversed form', () => {
    expect(buildLadderFilterValue(['jason', 'priem'], 1))
      .toBe('"jason priem" OR "priem jason"');
  });

  it('step 1 with ≥3 tokens reverses on the last token only', () => {
    expect(buildLadderFilterValue(['ana', 'costa', 'almeida'], 1))
      .toBe('"ana costa almeida" OR "almeida ana costa"');
  });

  it('step 1 with one token emits it alone', () => {
    expect(buildLadderFilterValue(['priem'], 1)).toBe('"priem"');
  });

  it('step 2 with 2 tokens equals step 1, so the ladder skips it', () => {
    expect(buildLadderFilterValue(['jason', 'priem'], 2))
      .toBe(buildLadderFilterValue(['jason', 'priem'], 1));
  });

  // BUG regression (oxjob #240, 2026-05-25):
  // Query "jason r priem" surfaced "J Priem" works at the top of the
  // dialog because the ladder NEVER generated `"jason priem"` as a
  // variant — step 3 dropped middles AND substituted with the initial
  // ("j priem"), but no rung produced the full-first / dropped-middles
  // form. So real "Jason Priem" raw_author_name rows were excluded from
  // the result set entirely; only "J Priem" rows came back at step 3.
  // Fix: step 2 also pushes <first> <last> + reverse when ≥3 tokens.
  it('step 2 with ≥3 tokens adds drop-middles variants', () => {
    expect(buildLadderFilterValue(['jason', 'r', 'priem'], 2))
      .toBe('"jason r priem" OR "priem jason r" OR "jason priem" OR "priem jason"');
  });

  it('step 2 with 2 tokens does NOT duplicate drop-middles (no middles to drop)', () => {
    // Drop-middles is a no-op here; <first> <last> IS the typed phrase.
    // Dedup squashes the collision; the value should equal the 2-tok form.
    expect(buildLadderFilterValue(['jason', 'priem'], 2))
      .toBe('"jason priem" OR "priem jason"');
  });

  it('step 3 adds first-initial substitution', () => {
    // For 2-token names step 3 adds "j priem" + "priem j".
    expect(buildLadderFilterValue(['jason', 'priem'], 3))
      .toBe('"jason priem" OR "priem jason" OR "j priem" OR "priem j"');
  });

  it('step 3 with ≥3 tokens carries the drop-middles variants forward', () => {
    // <first> <last> + reverse from step 2 must still be present at step 3.
    expect(buildLadderFilterValue(['jason', 'r', 'priem'], 3))
      .toBe(
        '"jason r priem" OR "priem jason r" OR ' +
        '"jason priem" OR "priem jason" OR ' +
        '"j priem" OR "priem j"'
      );
  });

  it('step 4 applies slop ~1 to the step-3 phrase set', () => {
    const v = buildLadderFilterValue(['jason', 'priem'], 4);
    expect(v.endsWith('"~1')).toBe(true);
    expect(v.split(' OR ').every(p => p.endsWith('"~1'))).toBe(true);
  });

  it('step 5 applies slop ~2', () => {
    const v = buildLadderFilterValue(['jason', 'priem'], 5);
    expect(v.split(' OR ').every(p => p.endsWith('"~2'))).toBe(true);
  });

  it('step 3 with a single-character first token does not add no-op variants', () => {
    // "j priem" — first token already 1 char, so step 3 has nothing new
    // to add and dedup squashes any collisions.
    const v3 = buildLadderFilterValue(['j', 'priem'], 3);
    const v2 = buildLadderFilterValue(['j', 'priem'], 2);
    expect(v3).toBe(v2);
  });

  it('returns null for empty tokens', () => {
    expect(buildLadderFilterValue([], 1)).toBe(null);
  });
});

describe('givenMatch', () => {
  it('matches exact-equal tokens', () => {
    expect(givenMatch('jason', 'jason')).toBe(true);
  });

  it('matches initial against full given', () => {
    expect(givenMatch('j', 'jason')).toBe(true);
    expect(givenMatch('jason', 'j')).toBe(true);
  });

  it('does not match unrelated givens', () => {
    expect(givenMatch('jason', 'richard')).toBe(false);
    expect(givenMatch('jason', 'r')).toBe(false);
  });
});

describe('findMatchedAuthorship', () => {
  it('finds the Priem authorship even when others co-author', () => {
    const w = mkWork('Heather Piwowar', 'Jason Priem', 'Vincent Larivière');
    expect(findMatchedAuthorship(w, 'Jason Priem')).toBe(1);
  });

  it('matches "J. Priem" against query "Jason Priem"', () => {
    const w = mkWork('Heather Piwowar', 'J. Priem');
    expect(findMatchedAuthorship(w, 'Jason Priem')).toBe(1);
  });

  // BUG 2 regression: ladder step 3 returned works where the matching
  // authorship was "Richard J. Priem" (rocket-fuel Priem) — given !=
  // "jason" so we must NOT accept that as a Jason Priem match.
  it('rejects "Richard J. Priem" for query "Jason Priem"', () => {
    const w = mkWork('M. F. Heidmann', 'Richard J. Priem');
    expect(findMatchedAuthorship(w, 'Jason Priem')).toBe(-1);
  });

  // BUG 2 regression: Phase 2's transformWork fell back to authorship[0]
  // when findMatchedAuthorship missed, displaying "M. F. Heidmann" as
  // the matched author for a query of "Jason Priem". The right behavior
  // for name-source rows is to drop the row, not pick a co-author.
  it('returns -1 when no authorship has compatible surname+given', () => {
    const w = mkWork('M. F. Heidmann', 'Richard J. Priem');
    expect(findMatchedAuthorship(w, 'Jason Priem')).toBe(-1);
    const w2 = mkWork('Alice Walker', 'Bob Jones');
    expect(findMatchedAuthorship(w2, 'Jason Priem')).toBe(-1);
  });

  it('handles diacritics + comma-flipped raw names', () => {
    const w = mkWork('Larivière, Vincent');
    expect(findMatchedAuthorship(w, 'Vincent Larivière')).toBe(0);
  });
});

describe('buildSearchUrls (orchestration)', () => {
  const API = 'https://api.openalex.org';
  const ME = 'A5023888391';

  // BUG 1 regression: title-like queries must NOT produce a name-ladder
  // URL. Pre-fix, "the state of oa" classified as author_name → ladder
  // fired → step 3's "t oa" matched garbage.
  it('"the state of oa" fires title.search only (no ladder URL)', () => {
    const { titleUrl, ladderStep1Url } = buildSearchUrls('the state of oa', ME, API);
    expect(titleUrl).toBeTruthy();
    expect(titleUrl).toContain('title.search');
    expect(titleUrl).toContain('include_xpac=true');
    expect(ladderStep1Url).toBe(null);
  });

  // Quoted queries are always title-only, regardless of word count.
  it('quoted query "..." fires title.search only', () => {
    const { titleUrl, ladderStep1Url } = buildSearchUrls('"the state of oa"', ME, API);
    expect(titleUrl).toContain('title.search');
    expect(ladderStep1Url).toBe(null);
  });

  it('"Jason Priem" fires BOTH name-ladder and title search', () => {
    const { titleUrl, ladderStep1Url, detected, ladderTokens } =
      buildSearchUrls('Jason Priem', ME, API);
    expect(detected.type).toBe('author_name');
    expect(titleUrl).toContain('title.search');
    expect(ladderStep1Url).toContain('raw_author_name.search');
    expect(ladderStep1Url).toContain('%22jason%20priem%22');
    expect(ladderTokens).toEqual(['jason', 'priem']);
  });

  it('all URLs include the type:!paratext exclusion', () => {
    const { titleUrl, ladderStep1Url } = buildSearchUrls('Jason Priem', ME, API);
    expect(titleUrl).toContain('type:!paratext');
    expect(ladderStep1Url).toContain('type:!paratext');
  });

  it('single-word query suppresses title.search (too noisy)', () => {
    const { titleUrl } = buildSearchUrls('neural', ME, API);
    expect(titleUrl).toBe(null);
  });

  it('excludes the current author from results', () => {
    const { titleUrl, ladderStep1Url } = buildSearchUrls('Jason Priem', ME, API);
    expect(titleUrl).toContain(`authorships.author.id:!${ME}`);
    expect(ladderStep1Url).toContain(`authorships.author.id:!${ME}`);
  });
});

describe('authorshipMatches', () => {
  it('surname-only query matches any author with that surname', () => {
    expect(authorshipMatches(mkAuthorship('Richard J. Priem'), ['priem'])).toBe(true);
    expect(authorshipMatches(mkAuthorship('M. F. Heidmann'), ['priem'])).toBe(false);
  });

  it('full-name query requires given compatibility', () => {
    expect(authorshipMatches(mkAuthorship('Jason Priem'), ['jason', 'priem'])).toBe(true);
    expect(authorshipMatches(mkAuthorship('J. Priem'), ['jason', 'priem'])).toBe(true);
    expect(authorshipMatches(mkAuthorship('Richard J. Priem'), ['jason', 'priem'])).toBe(false);
  });
});

describe('computeFullMatchCount', () => {
  const q2 = ['jason', 'priem'];
  const q3 = ['jason', 'r', 'priem'];

  // Spec walkthrough from Jason 2026-05-25:
  //   "jason priem" → "Jason Priem" / "Jason R Priem" tier-2, "J Priem" tier-1
  it('query "jason priem": full-form Priem variants get 2, initial-only gets 1', () => {
    expect(computeFullMatchCount(mkAuthorship('Jason Priem'), q2)).toBe(2);
    expect(computeFullMatchCount(mkAuthorship('Jason R Priem'), q2)).toBe(2);
    expect(computeFullMatchCount(mkAuthorship('Jason Robert Priem'), q2)).toBe(2);
    expect(computeFullMatchCount(mkAuthorship('J Priem'), q2)).toBe(1);
    expect(computeFullMatchCount(mkAuthorship('J. Priem'), q2)).toBe(1);
  });

  it('query "jason r priem" tiers as 3 / 2 / 2 / 1', () => {
    expect(computeFullMatchCount(mkAuthorship('Jason R Priem'), q3)).toBe(3);
    expect(computeFullMatchCount(mkAuthorship('Jason Priem'), q3)).toBe(2);
    expect(computeFullMatchCount(mkAuthorship('J R Priem'), q3)).toBe(2);
    expect(computeFullMatchCount(mkAuthorship('J Priem'), q3)).toBe(1);
  });

  it('initial substitution gets ZERO credit (no full match)', () => {
    // Surname matches in full, "j" cand vs "jason" typed is initial sub only.
    expect(computeFullMatchCount(mkAuthorship('J Priem'), ['jason', 'priem'])).toBe(1);
  });

  it('normalizes diacritics and comma-flipped raw names', () => {
    expect(computeFullMatchCount(mkAuthorship('Larivière, Vincent'), ['vincent', 'lariviere'])).toBe(2);
  });

  it('returns 0 for empty inputs', () => {
    expect(computeFullMatchCount(mkAuthorship(''), q2)).toBe(0);
    expect(computeFullMatchCount(mkAuthorship('Jason Priem'), [])).toBe(0);
  });
});

describe('isAlreadyOnProfile', () => {
  const ME = 'A5023888391';
  const mkAuthorshipWithId = (name, id) => ({
    raw_author_name: name,
    author: { id: id ? `https://openalex.org/${id}` : null, display_name: name },
  });

  it('true when any authorship.author.id matches the profile owner', () => {
    const w = {
      authorships: [
        mkAuthorshipWithId('Heather Piwowar', 'A5048491430'),
        mkAuthorshipWithId('Jason Priem', ME),
      ],
    };
    expect(isAlreadyOnProfile(w, ME)).toBe(true);
  });

  it('false when no authorship resolves to the profile owner (duplicate-paper case)', () => {
    // Real shape from oxjob #240 follow-up — the all-caps duplicate of
    // "The State of OA" has "J. Priem" pointed to a different author
    // entity, NOT Jason's canonical id.
    const w = {
      authorships: [
        mkAuthorshipWithId('H. Piwowar', 'A5048491430'),
        mkAuthorshipWithId('J. Priem', 'A5047056791'),
      ],
    };
    expect(isAlreadyOnProfile(w, ME)).toBe(false);
  });

  it('case-insensitive on the author id', () => {
    const w = {
      authorships: [mkAuthorshipWithId('Jason Priem', ME.toLowerCase())],
    };
    expect(isAlreadyOnProfile(w, ME)).toBe(true);
  });

  it('false for malformed work / missing fields', () => {
    expect(isAlreadyOnProfile({}, ME)).toBe(false);
    expect(isAlreadyOnProfile({ authorships: [] }, ME)).toBe(false);
    expect(isAlreadyOnProfile({ authorships: [{}] }, ME)).toBe(false);
  });
});

describe('makeResultComparator (sort key)', () => {
  // Build a tagged row the way doSearch will after enrichment.
  const row = (id, opts) => ({
    id,
    cited_by_count: opts.cites ?? 0,
    _alreadyOnProfile: !!opts.alreadyOn,
    _fullMatchCount: opts.full ?? 0,
    _relevanceScore: opts.relevance ?? 0,
  });

  // Sort returns ordered ids by applying the comparator.
  const sortIds = (rows, cmp) => [...rows].sort(cmp).map(r => r.id);

  it('name-query: full match count is the primary key, citations break ties', () => {
    const cmp = makeResultComparator('author_name');
    const rows = [
      row('A', { full: 1, cites: 10000 }),  // tier 1, hugely cited — still below tier 2
      row('B', { full: 2, cites: 100 }),     // tier 2, modest cites
      row('C', { full: 2, cites: 5000 }),    // tier 2, more cites — wins
      row('D', { full: 1, cites: 50 }),
    ];
    expect(sortIds(rows, cmp)).toEqual(['C', 'B', 'A', 'D']);
  });

  // Already-on-profile is now a visual flag only — Google Scholar UX
  // interleaves by relevance, doesn't anchor to bottom. (Bottom-anchor
  // version surprised users in 2026-05-25 QA because their top-cited
  // papers — usually already on profile — fell below low-cited variants
  // they didn't recognize.)
  it('name-query: already-on-profile does NOT change order', () => {
    const cmp = makeResultComparator('author_name');
    const rows = [
      row('A', { full: 2, cites: 10000, alreadyOn: true }),   // top tier, top cites
      row('B', { full: 1, cites: 50, alreadyOn: false }),
      row('C', { full: 2, cites: 5000, alreadyOn: false }),
    ];
    // Sorted by tier desc, then cites desc — alreadyOn is irrelevant.
    expect(sortIds(rows, cmp)).toEqual(['A', 'C', 'B']);
  });

  it('title-query: relevance_score is primary, citations break ties', () => {
    const cmp = makeResultComparator('title');
    const rows = [
      row('A', { relevance: 50, cites: 100 }),
      row('B', { relevance: 170, cites: 5 }),
      row('C', { relevance: 170, cites: 200 }),  // tied relevance, more cites — wins
    ];
    expect(sortIds(rows, cmp)).toEqual(['C', 'B', 'A']);
  });

  // Walked end-to-end with the canonical Jason Priem example.
  it('walked example: query "Jason Priem" interleaves by relevance, not on-profile', () => {
    const cmp = makeResultComparator('author_name');
    const rows = [
      row('most-cited-jason-on',  { full: 2, cites: 99999, alreadyOn: true }),  // top tier, top cites — stays at top even on profile
      row('next-cited-jason',     { full: 2, cites: 10000 }),
      row('low-cited-jason',      { full: 2, cites: 50 }),
      row('high-cited-j-init-on', { full: 1, cites: 5000, alreadyOn: true }),
      row('low-cited-j-init',     { full: 1, cites: 10 }),
    ];
    expect(sortIds(rows, cmp)).toEqual([
      'most-cited-jason-on',
      'next-cited-jason',
      'low-cited-jason',
      'high-cited-j-init-on',
      'low-cited-j-init',
    ]);
  });
});

// oxjob #2962 (2026-12-04): a busy namesake's works sit on the namesake's
// profile and used to fill the top of the list. Within a match tier, a
// seat on no profile now comes first.
describe('makeResultComparator: seat on another profile (name queries)', () => {
  const row = (id, opts) => ({
    id,
    cited_by_count: opts.cites ?? 0,
    _fullMatchCount: opts.full ?? 0,
    _relevanceScore: opts.relevance ?? 0,
    _seatOnOtherProfile: !!opts.other,
  });
  const sortIds = (rows, cmp) => [...rows].sort(cmp).map(r => r.id);

  it('within a tier, a seat on no profile beats a more-cited seat on another profile', () => {
    const cmp = makeResultComparator('author_name');
    const rows = [
      row('namesake-big', { full: 2, cites: 9000, other: true }),
      row('free-small',   { full: 2, cites: 10 }),
      row('namesake-mid', { full: 2, cites: 500, other: true }),
      row('free-big',     { full: 2, cites: 800 }),
    ];
    expect(sortIds(rows, cmp)).toEqual(['free-big', 'free-small', 'namesake-big', 'namesake-mid']);
  });

  it('the full-match tier still comes first', () => {
    const cmp = makeResultComparator('author_name');
    const rows = [
      row('initial-free',   { full: 1, cites: 5 }),
      row('fullname-other', { full: 2, cites: 5, other: true }),
    ];
    expect(sortIds(rows, cmp)).toEqual(['fullname-other', 'initial-free']);
  });

  it('title queries ignore it', () => {
    const cmp = makeResultComparator('title');
    const rows = [
      row('A', { relevance: 200, cites: 1, other: true }),
      row('B', { relevance: 50, cites: 1 }),
    ];
    expect(sortIds(rows, cmp)).toEqual(['A', 'B']);
  });
});

describe('isSeatOnOtherProfile', () => {
  const ME = 'A5000000001';
  it('a seat on no profile is false', () => {
    expect(isSeatOnOtherProfile({ author: { id: null } }, ME)).toBe(false);
    expect(isSeatOnOtherProfile({ author: {} }, ME)).toBe(false);
    expect(isSeatOnOtherProfile({}, ME)).toBe(false);
  });
  it("a seat on the owner's profile is false, in any id form", () => {
    expect(isSeatOnOtherProfile({ author: { id: 'https://openalex.org/A5000000001' } }, ME)).toBe(false);
    expect(isSeatOnOtherProfile({ author: { id: 'a5000000001' } }, ME)).toBe(false);
  });
  it('a seat on another profile is true', () => {
    expect(isSeatOnOtherProfile({ author: { id: 'https://openalex.org/A5000000002' } }, ME)).toBe(true);
  });
});

describe('dedupeWorksById', () => {
  it('keeps the first row per id, in order', () => {
    const rows = [{ id: 'W1', n: 1 }, { id: 'W2' }, { id: 'W1', n: 2 }, { id: 'W3' }];
    const out = dedupeWorksById(rows);
    expect(out.map(w => w.id)).toEqual(['W1', 'W2', 'W3']);
    expect(out[0].n).toBe(1);
  });
  it('drops rows with no id and takes empty input', () => {
    expect(dedupeWorksById([{ id: null }, {}, { id: 'W1' }]).map(w => w.id)).toEqual(['W1']);
    expect(dedupeWorksById([])).toEqual([]);
    expect(dedupeWorksById(undefined)).toEqual([]);
  });
});

describe('mergeSortPreflight', () => {
  // Build a tagged row the way transformWork will after Phase 3 enrichment.
  const tag = (id, opts = {}) => ({
    id,
    cited_by_count: opts.cites ?? 0,
    _alreadyOnProfile: !!opts.alreadyOn,
    _fullMatchCount: opts.full ?? 0,
    _relevanceScore: opts.relevance ?? 0,
    _searchSource: opts.source || 'name',
  });

  it('dedupes overlapping work ids — name-source row wins', () => {
    const name = [tag('W1', { source: 'name', full: 2, cites: 100 })];
    const title = [tag('W1', { source: 'title', full: 0, cites: 100 })];
    const merged = mergeSortPreflight(name, title, 'author_name');
    expect(merged.map(w => w.id)).toEqual(['W1']);
    expect(merged[0]._searchSource).toBe('name');
  });

  it('sorts the merged stream by the chosen comparator', () => {
    const name = [
      tag('A', { source: 'name', full: 1, cites: 10000 }),
      tag('B', { source: 'name', full: 2, cites: 100 }),
    ];
    const title = [
      tag('C', { source: 'title', full: 0, cites: 50000 }),
    ];
    const merged = mergeSortPreflight(name, title, 'author_name');
    // name-query sort: tier 2 first, then tier 1 (citations break ties);
    // title-source row has full=0 → lowest tier.
    expect(merged.map(w => w.id)).toEqual(['B', 'A', 'C']);
  });

  // Walked Phase 3 example — query "Jason Priem" with mixed sources +
  // a duplicate variant that's already on the profile. Already-on-
  // profile is a visual flag only; the row sits where its tier + cites
  // put it (oxjob #240, 2026-05-25 follow-up after the bottom-anchor
  // version surprised users).
  it('walked example: interleaved by tier + cites, on-profile is just a visual flag', () => {
    const name = [
      tag('most-cited-jason',  { source: 'name', full: 2, cites: 12000 }),
      tag('already-on-dup',    { source: 'name', full: 2, cites: 9000, alreadyOn: true }),  // interleaves by cites
      tag('low-cited-jason',   { source: 'name', full: 2, cites: 800 }),
      tag('high-cited-j-init', { source: 'name', full: 1, cites: 5000 }),
      tag('low-cited-j-init',  { source: 'name', full: 1, cites: 200 }),
    ];
    const title = [
      // Title leg duplicate of the canonical paper — drop in favor of name.
      tag('most-cited-jason',  { source: 'title', relevance: 200, cites: 12000 }),
    ];
    const merged = mergeSortPreflight(name, title, 'author_name');
    expect(merged.map(w => w.id)).toEqual([
      'most-cited-jason',
      'already-on-dup',
      'low-cited-jason',
      'high-cited-j-init',
      'low-cited-j-init',
    ]);
    // Confirm the dedup picked the NAME variant (gate-passed) over the title one.
    expect(merged[0]._searchSource).toBe('name');
  });

  it('title-typed query: secondary key is relevance, not full-match count', () => {
    const title = [
      tag('A', { source: 'title', relevance: 50, cites: 1 }),
      tag('B', { source: 'title', relevance: 200, cites: 1 }),
    ];
    const merged = mergeSortPreflight([], title, 'title');
    expect(merged.map(w => w.id)).toEqual(['B', 'A']);
  });

  it('handles empty inputs', () => {
    expect(mergeSortPreflight([], [], 'author_name')).toEqual([]);
    expect(mergeSortPreflight([tag('A')], [], 'author_name').map(w => w.id)).toEqual(['A']);
    expect(mergeSortPreflight([], [tag('B', { source: 'title' })], 'title').map(w => w.id)).toEqual(['B']);
  });
});

// ---------------------------------------------------------------------------
// Cascading matcher (oxjob #882)

import {
  nameTokenVariants,
  findMatchedAuthorshipCascade,
  findMatchedAuthorshipCascadeDetail,
} from '../components/AuthorCuration/addWorksSearch.helpers.js';

describe('nameTokenVariants', () => {
  it('returns one variant for comma-free names', () => {
    expect(nameTokenVariants('Jason Priem')).toEqual([['jason', 'priem']]);
  });

  it('returns both interpretations for comma names', () => {
    expect(nameTokenVariants('Priem, Jason')).toEqual([
      ['jason', 'priem'],
      ['priem', 'jason'],
    ]);
  });

  it('handles the incident byline "Laureline, Lemoine,"', () => {
    expect(nameTokenVariants('Laureline, Lemoine,')).toEqual([
      ['lemoine', 'laureline'],
      ['laureline', 'lemoine'],
    ]);
  });

  it('returns [] for empty/garbage input', () => {
    expect(nameTokenVariants('')).toEqual([]);
    expect(nameTokenVariants(null)).toEqual([]);
  });
});

describe('findMatchedAuthorshipCascade', () => {
  it('tier 1: agrees with findMatchedAuthorship when the strict rule hits', () => {
    const work = mkWork('A. Coauthor', 'Jason Priem', 'B. Coauthor');
    expect(findMatchedAuthorshipCascade(work, 'Jason Priem')).toBe(
      findMatchedAuthorship(work, 'Jason Priem')
    );
    expect(findMatchedAuthorshipCascade(work, 'Jason Priem')).toBe(1);
  });

  it('tier 1: keeps first-hit-wins semantics of the strict rule', () => {
    const work = mkWork('Jason Priem', 'J. Priem');
    expect(findMatchedAuthorshipCascade(work, 'Jason Priem')).toBe(0);
  });

  it('tier 2: resolves the CNRS incident — reversed-comma byline attaches to the RIGHT slot, not slot 0', () => {
    // W7105729755: Laureline's byline is "Laureline, Lemoine," (Given,
    // Family). The old matcher reversed it, failed, and fell back to the
    // first author (Victoria) — the bug this job fixes.
    const work = mkWork(
      'Pfeffer-Meyer, Victoria',
      'Dupont, Alice',
      'Laureline, Lemoine,'
    );
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(2);
  });

  it('tier 2: query-side comma variants also work', () => {
    const work = mkWork('A. Coauthor', 'Jason Priem');
    expect(findMatchedAuthorshipCascade(work, 'Jason, Priem,')).toBe(1);
  });

  it('tier 3: initials out of strict position', () => {
    // "Lemoine L." tokenizes to [lemoine, l] — surname not last, so the
    // strict rule and comma variants both miss; position-free initials
    // matching finds it.
    const work = mkWork('Pfeffer-Meyer, Victoria', 'Lemoine L.');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(1);
  });

  it('tier 4 design tradeoff: a UNIQUE surname-only overlap does attach', () => {
    // "Bob Lemoine" shares only the surname, but it is the single
    // token-overlapping slot on the work — per the #882 cascade design
    // the loosest tier accepts a unique any-token-overlap hit. The
    // uniqueness gate is the guard: add a second Lemoine and it refuses
    // (see ambiguity test below).
    const work = mkWork('Bob Lemoine', 'Someone Else');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(0);
  });

  it('tier 4: surname overlap on TWO slots is ambiguous — refuses', () => {
    const work = mkWork('Bob Lemoine', 'Ann Lemoine');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(-1);
  });

  it('tier 4: unique full-token overlap (mangled surname)', () => {
    const work = mkWork('Smith John', 'Lemoinne Laureline');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(1);
  });

  it('refuses on ambiguity at a loose tier instead of guessing', () => {
    const work = mkWork('Lemoine L.', 'Lemoine L. B.');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(-1);
  });

  it('detail: reports the tied slots on ambiguity (for manual-pick UIs)', () => {
    const work = mkWork('Lemoine L.', 'Other Person', 'Lemoine L. B.');
    expect(
      findMatchedAuthorshipCascadeDetail(work, 'Laureline Lemoine')
    ).toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 2] });
  });

  it('detail: reports the single winner and empty list on none', () => {
    const work = mkWork('A. Coauthor', 'Jason Priem');
    expect(findMatchedAuthorshipCascadeDetail(work, 'Jason Priem'))
      .toEqual({ idx: 1, tier: 1, candidateIdxs: [1] });
    expect(findMatchedAuthorshipCascadeDetail(mkWork('X Y'), 'Jason Priem'))
      .toEqual({ idx: -1, tier: 'none', candidateIdxs: [] });
  });

  it('refuses junk authorship lists — the ":none" case', () => {
    // W7108204801: the work's only authorship is the literal string
    // ":none". The old fallback attached the claimant to it.
    const work = mkWork(':none');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(-1);
  });

  it('refuses when nothing overlaps at all', () => {
    const work = mkWork('Pfeffer-Meyer, Victoria', 'Dupont, Alice');
    expect(findMatchedAuthorshipCascade(work, 'Laureline Lemoine')).toBe(-1);
  });

  it('handles empty inputs', () => {
    expect(findMatchedAuthorshipCascade({ authorships: [] }, 'X Y')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('A B'), '')).toBe(-1);
  });

  it('single-letter tokens never drive tier-4 overlap', () => {
    // Sharing only the initial "l" must not identify a person.
    const work = mkWork('L. Dubois', 'M. Martin');
    expect(findMatchedAuthorshipCascade(work, 'L. Lemoine')).toBe(-1);
  });
});

// ---------------------------------------------------------------------------
// Bylines in other scripts and spellings (oxjob #1562)

import {
  spellingVariants,
} from '../components/AuthorCuration/addWorksSearch.helpers.js';
import {
  foldName,
  hasNonLatinLetters,
  romanizations,
  spellingKey,
} from '../components/AuthorCuration/nameScripts.js';

// Fictional records shaped like real ones.
// W_CYRILLIC: one authorship, the full Russian name in Cyrillic.
const W_CYRILLIC = {
  id: 'W_CYRILLIC',
  authorships: [mkAuthorship('Иванова Анна Сергеевна')],
};
// W_LATIN: the same author on a preprint, Latin bylines, family name first.
const W_LATIN = {
  id: 'W_LATIN',
  authorships: [
    mkAuthorship('Petrov Ivan, N.'),
    mkAuthorship('Ivanova Anna, S.'),
    mkAuthorship('Sidorova Olga, V.'),
  ],
};

describe('nameTokens keeps letters of every script', () => {
  it('keeps Cyrillic, Greek and CJK letters as typed', () => {
    expect(nameTokens('Иванова Анна Сергеевна'))
      .toEqual(['иванова', 'анна', 'сергеевна']);
    // й and Greek accents stay: the API's phrase search does not fold them.
    expect(nameTokens('Сергей Иванов')).toEqual(['сергей', 'иванов']);
    expect(nameTokens('Γεώργιος Παπαδόπουλος'))
      .toEqual(['γεώργιος', 'παπαδόπουλος']);
    expect(nameTokens('张伟')).toEqual(['张伟']);
  });

  it('folds Latin letters that NFD leaves alone instead of dropping them', () => {
    expect(nameTokens('Łukasz Kowalski')).toEqual(['lukasz', 'kowalski']);
    expect(nameTokens('Nguyễn Đức')).toEqual(['nguyen', 'duc']);
    expect(nameTokens('Øystein Ørsted')).toEqual(['oystein', 'orsted']);
  });

  it('drops modifier-letter apostrophes like any punctuation', () => {
    expect(nameTokens('Desmond OʼNeill')).toEqual(nameTokens('Desmond O’Neill'));
  });

  it('any space separates words; a full-width comma is a comma', () => {
    expect(nameTokens('Иванова Анна')).toEqual(['иванова', 'анна']);
    expect(nameTokens('山田　太郎')).toEqual(['山田', '太郎']);
    expect(nameTokens('山田，太郎')).toEqual(['太郎', '山田']);
  });

  it('a Cyrillic name now builds a name-ladder search', () => {
    const urls = buildSearchUrls('Иванова Анна Сергеевна', 'A123', 'https://api.openalex.org');
    expect(urls.ladderStep1Url).toContain(
      encodeURIComponent('"иванова анна сергеевна"')
    );
  });
});

describe('nameScripts', () => {
  it('foldName strips Latin accents only', () => {
    expect(foldName('Larivière')).toBe('lariviere');
    expect(foldName('Йошкар')).toBe('йошкар');
  });

  it('hasNonLatinLetters', () => {
    expect(hasNonLatinLetters('A. S. Ivanova')).toBe(false);
    expect(hasNonLatinLetters('Nguyễn Đức')).toBe(false);
    // The modifier apostrophe is a letter, but not a non-Latin one.
    expect(hasNonLatinLetters('Desmond OʼNeill')).toBe(false);
    expect(hasNonLatinLetters('Иванова')).toBe(true);
    expect(hasNonLatinLetters('张伟')).toBe(true);
  });

  it('romanizes Cyrillic under Russian and Ukrainian conventions', () => {
    expect(romanizations('гаврилова')).toEqual(['gavrilova', 'havrilova']);
    expect(romanizations('priem')).toEqual(['priem']);
  });

  it('spellingKey: the common romanizations of one name agree', () => {
    const keys = ['pokrovskiy', 'pokrovskii', 'pokrovsky', 'pokrovskij', 'pokrovski']
      .map(spellingKey);
    expect(new Set(keys).size).toBe(1);
    expect(spellingKey('yuri')).toBe(spellingKey('iurii'));
    expect(spellingKey('natalya')).toBe(spellingKey('nataliia'));
    expect(spellingKey('khabarov')).toBe(spellingKey('habarov'));
    expect(spellingKey('aleksandr')).toBe(spellingKey('alexandr'));
    expect(spellingKey('sergeyevich')).toBe(spellingKey('sergeevich'));
    expect(spellingKey('comoutos')).toBe(spellingKey('komoutos'));
  });

  it('spellingKey keeps distinct names apart', () => {
    expect(spellingKey('chang')).not.toBe(spellingKey('kang'));
    expect(spellingKey('tsai')).not.toBe(spellingKey('kai'));
    expect(spellingKey('liu')).not.toBe(spellingKey('lu'));
    expect(spellingKey('tian')).not.toBe(spellingKey('tan'));
  });

  it('spellingKey keeps the first letter so initials still line up', () => {
    expect(spellingKey('yuri')[0]).toBe('i');
    expect(spellingKey('inna')[0]).toBe('i');
  });

  it('spellingVariants: family-first order tried for non-Latin names only', () => {
    expect(spellingVariants('Иванова Анна Сергеевна')).toContainEqual(
      ['ana', 'sergevna', 'ivanova']
    );
    expect(spellingVariants('Jason Priem')).toEqual([['iason', 'prem']]);
    // Joined initials split: "A.S." reads as two initials.
    expect(spellingVariants('A.S. IVANOVA')).toEqual([['a', 's', 'ivanova']]);
  });
});

describe('cascade across scripts (oxjob #1562)', () => {
  it('"A. S. Ivanova" finds her full Cyrillic byline', () => {
    expect(findMatchedAuthorshipCascadeDetail(W_CYRILLIC, 'A. S. Ivanova'))
      .toEqual({ idx: 0, tier: 2, candidateIdxs: [0], via: 'spelling' });
  });

  it('and the other way round: a Cyrillic profile name finds her Latin byline', () => {
    expect(findMatchedAuthorshipCascade(W_LATIN, 'Иванова Анна Сергеевна'))
      .toBe(1);
  });

  it('a Cyrillic profile name still matches its own Cyrillic byline exactly', () => {
    expect(findMatchedAuthorshipCascadeDetail(W_CYRILLIC, 'Иванова Анна Сергеевна'))
      .toEqual({ idx: 0, tier: 1, candidateIdxs: [0] });
  });

  it('a full match in another script beats a shared given name in the same one', () => {
    const work = mkWork('Анна Петрова', 'A. S. Ivanova');
    expect(findMatchedAuthorshipCascade(work, 'Иванова Анна Сергеевна')).toBe(1);
  });

  it('Greek, Ukrainian and Russian initials', () => {
    expect(findMatchedAuthorshipCascade(
      mkWork('Nikos Georgiou', 'Χρήστος Παπαδόπουλος'), 'Hristos Papadopoulos'
    )).toBe(1);
    expect(findMatchedAuthorshipCascade(
      mkWork('Χαράλαμπος Ευαγγέλου'), 'Haralambos Evangelou'
    )).toBe(0);
    // Greek κ written as c.
    expect(findMatchedAuthorshipCascade(
      mkWork('Παπαστεργίου , Μαρίνα', 'Κομούτος , Νικόλαος'), 'Nikolaos Comoutos'
    )).toBe(1);
    expect(findMatchedAuthorshipCascade(
      mkWork('Григорій Шевченко'), 'Hryhorii Shevchenko'
    )).toBe(0);
    expect(findMatchedAuthorshipCascade(
      mkWork('Petrov P.', 'Ю. А. Иванов'), 'Yuri Ivanov'
    )).toBe(1);
  });

  it('two Latin names are never compared by spelling key', () => {
    expect(findMatchedAuthorshipCascade(
      mkWork('Ivanov A.', 'Pokrovsky D.'), 'Dmitriy Pokrovskiy'
    )).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('Hao Lu'), 'Wei Liu')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('Bob Smyth'), 'Alice Smith')).toBe(-1);
  });

  it('a two-letter given name is not an initial', () => {
    expect(findMatchedAuthorshipCascade(mkWork('Алиса Смит'), 'Al Smith')).toBe(-1);
  });

  it('never overrides an answer the exact cascade gives', () => {
    // The same person listed twice, in English and Russian: the exact
    // cascade picks the Latin seat, as it did before #1562.
    const doubled = mkWork('Ivanova Anna S.', 'Иванова Анна Сергеевна');
    expect(findMatchedAuthorshipCascadeDetail(doubled, 'A. S. Ivanova'))
      .toEqual({ idx: 0, tier: 3, candidateIdxs: [0] });
    // An ambiguous exact answer stays a refusal.
    const twoLemoines = mkWork('Bob Lemoine', 'Ann Lemoine', 'Лемуан Л.');
    expect(findMatchedAuthorshipCascadeDetail(twoLemoines, 'Laureline Lemoine').tier)
      .toBe('ambiguous');
  });

  it('refuses when two slots match across scripts', () => {
    const work = mkWork('Иванов И.', 'Иванов И. П.');
    const d = findMatchedAuthorshipCascadeDetail(work, 'Ivan Ivanov');
    expect(d).toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1], via: 'spelling' });
  });

  it('never matches across scripts on a shared word alone', () => {
    expect(findMatchedAuthorshipCascade(W_CYRILLIC, 'Anna Smirnova')).toBe(-1);
  });

  it('nothing in common is still none', () => {
    expect(findMatchedAuthorshipCascadeDetail(W_CYRILLIC, 'Jason Priem'))
      .toEqual({ idx: -1, tier: 'none', candidateIdxs: [] });
  });
});

describe('cascade falls back to the profile\'s other names (oxjob #1562)', () => {
  it('matches a Chinese byline through display_name_alternatives', () => {
    const work = mkWork('李娜', '张伟');
    expect(findMatchedAuthorshipCascade(work, 'Wei Zhang')).toBe(-1);
    expect(findMatchedAuthorshipCascadeDetail(work, 'Wei Zhang', {
      alternatives: ['Wei Zhang', 'Zhang Wei', '张伟'],
    })).toEqual({ idx: 1, tier: 1, candidateIdxs: [1], via: 'alternatives' });
  });

  it('matches a former name', () => {
    const work = mkWork('A. Coauthor', 'M. Smith');
    expect(findMatchedAuthorshipCascade(work, 'Mary Doe')).toBe(-1);
    expect(findMatchedAuthorshipCascade(work, 'Mary Doe', {
      alternatives: ['M. Doe', 'Mary Smith'],
    })).toBe(1);
  });

  it('refuses when the other names point at two different slots', () => {
    const work = mkWork('张伟', '李娜');
    const d = findMatchedAuthorshipCascadeDetail(work, 'Wei Zhang', {
      alternatives: ['张伟', '李娜'],
    });
    expect(d).toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1], via: 'alternatives' });
  });

  it('skips one-word Latin names and initials read as family names', () => {
    const work = mkWork('Bob Smith', 'S. P. Ahlen');
    expect(findMatchedAuthorshipCascade(work, 'Stefan Poe', {
      alternatives: ['Smith', 'Poe, S.'],
    })).toBe(-1);
  });

  it('never uses the any-token overlap for other names', () => {
    // "Anna Petrova" shares only the given name with an alternative.
    const work = mkWork('Anna Petrova', '王芳');
    expect(findMatchedAuthorshipCascade(work, 'Wei Zhang', {
      alternatives: ['Anna Ivanova'],
    })).toBe(-1);
  });

  it('is not consulted when the display name already decided', () => {
    const work = mkWork('Jason Priem', 'Heather Piwowar');
    expect(findMatchedAuthorshipCascade(work, 'Jason Priem', {
      alternatives: ['Heather Piwowar'],
    })).toBe(0);
  });
});

describe('the profile\'s other names break a tie at the overlap tier (oxjob #2892)', () => {
  // A long name shares words with co-authors: "Ana Costa de Almeida"
  // overlaps both "Ana Costa" and "Rui Carvalho De Almeida".
  const NAME = 'Ana Costa de Almeida';
  const ALTS = ['Costa, Ana', 'Ana Costa', 'Ana De Almeida', 'Ana Costa De Almeida'];

  it('picks the tied seat that one of the other names matches', () => {
    const work = mkWork('Ana Costa', 'Rui Carvalho De Almeida');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1] });
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, { alternatives: ALTS }))
      .toEqual({ idx: 0, tier: 1, candidateIdxs: [0], via: 'alternatives' });
  });

  it('finds the seat in any position, initials included', () => {
    const work = mkWork('Maria Souza', 'A. Costa', 'Pedro de Almeida', 'Rui Pereira');
    expect(findMatchedAuthorshipCascade(work, NAME)).toBe(-1);
    expect(findMatchedAuthorshipCascade(work, NAME, { alternatives: ALTS })).toBe(1);
  });

  it('keeps the refusal when the shorter form matches two of the tied seats', () => {
    const work = mkWork('Ana Costa', 'A. Costa', 'Rui de Almeida');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, { alternatives: ALTS }))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1, 2] });
  });

  it('ignores other names that are not a shorter form of the display name', () => {
    // A profile holding a wrong work carries its byline as an alternative;
    // in a tie it would pick that co-author. Initials-only forms are out too.
    const work = mkWork('Rui Costa', 'Pedro de Almeida');
    for (const alternatives of [['Rui Costa'], ['R. Costa'], ['Costa, R.'], ['Costa']]) {
      expect(findMatchedAuthorshipCascadeDetail(work, NAME, { alternatives }))
        .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1] });
    }
  });

  it('keeps the refusal when a foreign name picks a seat outside the tie', () => {
    const work = mkWork('Ana Costa', 'Rui de Almeida', 'Clara Santos');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, {
      alternatives: ['Clara Santos'],
    })).toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1] });
  });

  it('keeps the refusal when no other name matches', () => {
    const work = mkWork('Ana Maria Costa', 'Rui de Almeida');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, {
      alternatives: ['Beatriz Costa'],
    })).toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1] });
  });

  it('leaves a single overlap hit as it was', () => {
    const work = mkWork('Ana Costa', 'Pedro Martins');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, {
      alternatives: ['Pedro Martins'],
    })).toEqual({ idx: 0, tier: 4, candidateIdxs: [0] });
  });
});

import { findNameRowMatch } from '../components/AuthorCuration/addWorksSearch.helpers.js';

describe('findNameRowMatch: name search typed in a non-Latin script (oxjob #1562)', () => {
  const q = 'Иванова Анна Сергеевна';

  it('keeps her bylines in any word order, initials included', () => {
    expect(findNameRowMatch(mkWork('Петров П.', 'Иванова Анна Сергеевна'), q)).toBe(1);
    expect(findNameRowMatch(mkWork('Анна Сергеевна Иванова'), q)).toBe(0);
    expect(findNameRowMatch(mkWork('Иванова А.С.'), q)).toBe(0);
    expect(findNameRowMatch(mkWork('Иванова, Анна'), q)).toBe(0);
  });

  it('drops a namesake who shares the family name and patronymic', () => {
    // The strict surname-last rule reads "Сергеевна" as the family name
    // and would keep all of these.
    expect(findNameRowMatch(mkWork('Иванова Ирина Сергеевна'), q)).toBe(-1);
    expect(findNameRowMatch(mkWork('Иванова, Елена Сергеевна'), q)).toBe(-1);
    expect(findMatchedAuthorship(mkWork('Иванова Ирина Сергеевна'), q)).toBe(0);
  });

  it('keeps a byline given in both scripts', () => {
    expect(findNameRowMatch(
      mkWork('Ivanova, Anna Sergeevna (Иванова, Анна Сергеевна)'), q
    )).toBe(0);
  });

  it('needs a full word in common and no extra words', () => {
    expect(findNameRowMatch(mkWork('И. А. С.'), q)).toBe(-1);
    expect(findNameRowMatch(mkWork('Иванова Анна Петровна'), q)).toBe(-1);
    expect(findNameRowMatch(mkWork('Иванова'), q)).toBe(-1);
  });

  it('refuses two matching slots', () => {
    expect(findNameRowMatch(mkWork('Иванова А.', 'Иванова А. С.'), q)).toBe(-1);
  });
});

// oxjob #3890 (ZD 30837): a name search finds works by the typed name.
// When the typed name is a co-author's and the profile's own name is
// printed on another seat, the row claims the owner's seat.
describe('ownerSeatForNameRow', () => {
  const OWNER = 'Samir Haddad';
  const seat = (work, typed, owner = OWNER) => ownerSeatForNameRow(
    work, findMatchedAuthorship(work, typed), owner
  );

  it("moves a co-author search to the owner's printed name", () => {
    expect(seat(mkWork('Omar Nadeem', 'Lina Awad', 'Samir haddad', 'Karim Saleh'), 'Omar Nadeem')).toBe(2);
    expect(seat(mkWork('Rana Fares', 'Lina Awad', 'Omar Nadeem', 'Samir Haddad'), 'Omar Nadeem')).toBe(3);
    expect(seat(mkWork('Nadeem, Omar', 'Haddad, Samir'), 'Omar Nadeem')).toBe(1);
  });

  it('moves a co-author who shares only a given name', () => {
    expect(seat(mkWork('Samir Kassab', 'Samir Haddad'), 'Samir Kassab')).toBe(1);
  });

  it("keeps the typed seat when the owner's name is on no seat", () => {
    expect(seat(mkWork('Omar Nadeem', 'Lina Awad'), 'Omar Nadeem')).toBe(0);
  });

  it("keeps the typed seat when it is the owner's", () => {
    expect(seat(mkWork('Omar Nadeem', 'S. Haddad'), 'S Haddad')).toBe(1);
    expect(seat(mkWork('Haddad, Samir', 'Omar Nadeem'), 'Samir Haddad')).toBe(0);
  });

  it('keeps a typed seat that carries the family name', () => {
    // A byline printing one person twice, or a generation mark.
    expect(seat(mkWork('Samir Haddad', 'Lina Awad', 'Samir R. Haddad Jr.'), 'Samir R. Haddad Jr.')).toBe(2);
    const w = mkWork('Haddad, S.R.', 'Хаддад, С.Р.');
    expect(ownerSeatForNameRow(w, 0, 'Самир Хаддад')).toBe(0);
  });

  it('never moves on the any-word overlap tier', () => {
    // 'Lina de Haddadi' shares only 'de' with 'Rita de Sousa': tier 4.
    const w = mkWork('Nour Faris', 'Lina de Haddadi');
    expect(ownerSeatForNameRow(w, 0, 'Rita de Sousa')).toBe(0);
  });

  it("keeps a former name's seat when no seat prints the display name", () => {
    expect(seat(mkWork('S. Nadeem', 'Lina Awad'), 'Samir Nadeem')).toBe(0);
  });

  it('passes through when there is no typed seat or no profile name', () => {
    expect(ownerSeatForNameRow(mkWork('Omar Nadeem'), -1, OWNER)).toBe(-1);
    expect(ownerSeatForNameRow(mkWork('Omar Nadeem', 'Samir Haddad'), 0, '')).toBe(0);
  });
});

describe('a claimed owner\'s seat beside co-authors who share "Md" or the family name (oxjob #4176, ZD 31279)', () => {
  // A5100674576 as served on 28 Dec 2026: display name and alternatives.
  const NAME = 'Md. Abdur Rahman';
  const ALTS = ['A. Rahman', 'Abdur Rahman', 'M. Abdur Rahman', 'M.A. Rahman', 'MD Abdur Rahman',
    'MD. Abdur Rahman', 'Md A. Rahman', 'Md Abdur Rahman', 'Md. Abdur Rahman', 'Md. Mohamed Rahman',
    'Md.A. Rahman', 'Md\u2024Abdur Rahman', 'Mohamed Abdur Rahman', 'Mohammed Abdur rahman',
    'Rahman, Md. Abdur', 'Rahman, Mohamed Abdur'];

  it('W7223992145: picks the seat that prints one of the profile\'s names word for word', () => {
    const work = mkWork('Md Hasanul Ferdaus', 'Faisal Alhwikem', 'Fares Alharbi', 'Mohamed Abdur Rahman',
      'Savitri Bevinakoppa', 'Mohammad Manzurul Islam', 'Md Sawkat Ali');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 3, 6] });
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, { alternatives: ALTS }))
      .toEqual({ idx: 3, tier: 1, candidateIdxs: [3], via: 'alternatives' });
  });

  it('W7204055269: no longer takes co-author "Md Arafatur Rahman"; picks the owner\'s printed name', () => {
    const work = mkWork('Silvia Sifath', 'Md Arafatur Rahman', 'Mohammed Abdur Rahman',
      'Md. Manjur Ahmed', 'Selwa Al-Hazzaa');
    expect(findMatchedAuthorship(work, NAME)).toBe(-1);
    expect(findMatchedAuthorshipCascadeDetail(work, NAME))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [1, 2, 3] });
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, { alternatives: ALTS }))
      .toEqual({ idx: 2, tier: 1, candidateIdxs: [2], via: 'alternatives' });
    // The name search for the profile's name drops the row instead of
    // offering the co-author's seat.
    expect(ownerSeatForNameRow(work, findMatchedAuthorship(work, NAME), NAME)).toBe(-1);
  });

  it('sets a conflicting seat aside only when the work prints a rival with the name\'s middle name', () => {
    // Rival 'Mohammed Abdur Rahman' present: 'Md Arafatur Rahman' is set aside.
    expect(findMatchedAuthorship(mkWork('Md Arafatur Rahman', 'Mohammed Abdur Rahman'), NAME)).toBe(-1);
    expect(findMatchedAuthorship(mkWork('Md Arafatur Rahman', 'Md A. Rahman', 'Mohammed Abdur Rahman'), NAME)).toBe(1);
    // No rival: two spellings of one person keep matching as before.
    expect(findMatchedAuthorship(mkWork('Md Arafatur Rahman'), NAME)).toBe(0);
    expect(findMatchedAuthorship(mkWork('Aqeel Shaker Mahmood', 'Ali Hassan'), 'Aqeel Shakir Mahmood')).toBe(0);
    expect(findMatchedAuthorship(mkWork('Andrew F.W. Ho'), 'Andrew Fu Wah Ho')).toBe(0);
    // A rival that fits as an initial only ('A. Rahman') is no rival.
    expect(findMatchedAuthorship(mkWork('Md Arafatur Rahman', 'Mohammed A. Rahman'), NAME)).toBe(0);
    // Middle names that pair in full or as an initial never conflict.
    const J = 'Jason R Priem';
    expect(findMatchedAuthorship(mkWork('Jason Robert Priem', 'Ruth R Priem'), J)).toBe(0);
    expect(findMatchedAuthorship(mkWork('Jason Xavier Priem', 'Jason Robert Priem'), 'Jason Robert Priem')).toBe(1);
    // A name whose middle is only an initial sets nothing aside: too weak.
    expect(findMatchedAuthorship(mkWork('Jason Xavier Priem', 'Jason R. Priem'), J)).toBe(0);
  });

  it('a set-aside seat with no rival on the work is still found as before', () => {
    const work = mkWork('Md Arafatur Rahman', 'Silvia Sifath');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME))
      .toEqual({ idx: 0, tier: 1, candidateIdxs: [0] });
  });

  it('only names of the display name\'s own person break the tie', () => {
    // "Rui Santos" on an "Ana Santos" profile shares only the family name.
    const work = mkWork('Rui Santos', 'Ana Lima');
    expect(findMatchedAuthorshipCascadeDetail(work, 'Ana Santos', { alternatives: ['Rui Santos'] }))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1] });
    // A name the seat only fits (not equals) doesn't count: no seat prints
    // "Mohamed Abdur Rahman" here.
    const fits = mkWork('Md Hasanul Ferdaus', 'Mohamed A. Rahman', 'Md Sawkat Ali');
    expect(findMatchedAuthorshipCascade(fits, NAME, { alternatives: ['Mohamed Abdur Rahman'] })).toBe(-1);
  });

  it('keeps the refusal when two tied seats each print one of the profile\'s names', () => {
    const work = mkWork('Md Hasanul Ferdaus', 'Mohamed Abdur Rahman', 'Mohammed Abdur Rahman');
    expect(findMatchedAuthorshipCascadeDetail(work, NAME, { alternatives: ALTS }))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1, 2] });
  });
});

describe('a compound family name printed with a hyphen (oxjob #4176)', () => {
  // `nameTokens` deletes hyphens: "E. Martínez-Laorden" read as the one
  // family name "martinezlaorden", and the overlap tier picked a co-author
  // who shares one word. Bylines from the live records (29 Dec 2026).
  it('W3121001629: picks "E. Martínez-Laorden", not co-author "María-Luisa Laorden"', () => {
    const work = mkWork('Javier Navarro-Zaragoza', 'E. Martínez-Laorden', 'F. Javier Teruel-Fernández',
      'Victoria Gómez-Murcia', 'Alberto Cánovas', 'María-Victoria Milanés', 'María-Luisa Laorden',
      'Pilar Almela');
    expect(findMatchedAuthorshipCascadeDetail(work, 'Elena Martínez Laorden'))
      .toEqual({ idx: 1, tier: 2, candidateIdxs: [1], via: 'hyphens' });
  });

  it('reads the other dashes bylines print (W2885184087 prints U+2010)', () => {
    const work = mkWork('J. A. Muina-Dono', 'A. Lamas‐Rodríguez', 'Ángel Fernández Rodríguez',
      'D. Chas-alvarez');
    expect(findMatchedAuthorshipCascade(work, 'Adolfo Lamas Rodríguez')).toBe(1);
    // W2302136374: co-author "D. Lopez" shares only a word.
    const lopez = mkWork('R. Marin-Lopez', 'F. Pereniguez-Garcia', 'G. Lopez-Millan', 'D. Lopez', 'A. DeKok');
    expect(findMatchedAuthorshipCascade(lopez, 'Gabriel López Millán')).toBe(2);
  });

  it('works both ways: a hyphenated given name, or a hyphen in the profile name only', () => {
    const work = mkWork('Gregorio Sánchez-Marín', 'María-José Portillo-Navarro', 'José G. Clavel');
    expect(findMatchedAuthorshipCascade(work, 'María José Portillo Navarro')).toBe(1);
    const renart = mkWork('Salvador Marín Hernández', 'Marcos Antón Renart', 'Marcos Ávalos Bracho');
    expect(findMatchedAuthorshipCascadeDetail(renart, 'Marcos Antón-Renart'))
      .toEqual({ idx: 1, tier: 2, candidateIdxs: [1], via: 'hyphens' });
  });

  it('is uniqueness-gated: two seats that fit refuse', () => {
    const work = mkWork('E. Martínez-Laorden', 'E. García-Laorden');
    expect(findMatchedAuthorshipCascadeDetail(work, 'Elena Martínez Laorden'))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1], via: 'hyphens' });
  });

  it('changes nothing when tiers 1-3 decide, or when no name has a hyphen', () => {
    // Tier 1 still wins over a hyphenated seat.
    const t1 = mkWork('E. Martínez-Laorden', 'Elena Laorden');
    expect(findMatchedAuthorshipCascadeDetail(t1, 'Elena Martínez Laorden'))
      .toEqual({ idx: 1, tier: 1, candidateIdxs: [1] });
    // No hyphen anywhere: the overlap decides as before.
    const plain = mkWork('María Luisa Laorden', 'Pilar Almela');
    expect(findMatchedAuthorshipCascadeDetail(plain, 'Elena Martínez Laorden'))
      .toEqual({ idx: 0, tier: 4, candidateIdxs: [0] });
  });
});

describe('a seat printed in the Arabic script for a profile named in Latin letters (oxjob #4530, ZD 31536)', () => {
  // A5066418457 as served on 1 Jan 2027 and W4291004526's byline (Urdu, as
  // page 1 of the PDF prints it; the owner is seat 3, without "Rizvi").
  const NAME = 'Syeda Shumaila Rubab Rizvi';
  const ALTS = ['Rizivi, Syeda Shumaila Rubab Rizivi', 'Rizvi, Shumaila Rubab', 'Rizvi, Syeda Shumaila Rubab',
    'Shumaila Rubab Rizvi Shah  , Syeda', 'Syeda Shumaila Rubab Razvī', 'Syeda Shumaila Rubab Rizvi'];
  const W4291004526 = mkWork('سجاد علی رئیسی', 'ثمینہ ہنجرا', 'سیدہ شمائلہ رباب');

  it('W4291004526: a DOI or ID lookup offers the owner\'s seat 3', () => {
    expect(findMatchedAuthorshipCascadeDetail(W4291004526, NAME, { alternatives: ALTS }))
      .toEqual({ idx: 2, tier: 3, candidateIdxs: [2], via: 'arabic' });
    expect(findMatchedAuthorshipCascade(W4291004526, NAME)).toBe(2);
  });

  it('each co-author\'s Latin name finds only their own seat', () => {
    expect(findMatchedAuthorshipCascade(W4291004526, 'Sajjad Ali Raeesi')).toBe(0);
    expect(findMatchedAuthorshipCascade(W4291004526, 'Samina Hanjra')).toBe(1);
    expect(findMatchedAuthorshipCascade(W4291004526, 'Muhammad Usman Khan')).toBe(-1);
  });

  it('refuses when two seats fit, and never reads a one-word seat', () => {
    expect(findMatchedAuthorshipCascadeDetail(mkWork('محمد عثمان', 'محمد عثمان خان'), 'Muhammad Usman Khan'))
      .toEqual({ idx: -1, tier: 'ambiguous', candidateIdxs: [0, 1], via: 'arabic' });
    expect(findMatchedAuthorshipCascade(mkWork('رباب'), 'Rubab Rizvi')).toBe(-1);
  });

  it('needs two words of two or more letters, in the name\'s order', () => {
    // "Ali" is one skeleton letter: 'محمد علی' has only one long word in common.
    expect(findMatchedAuthorshipCascade(mkWork('محمد علی'), 'Muhammad Ali Raza')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('رباب شمائلہ'), 'Shumaila Rubab Rizvi')).toBe(-1);
  });

  it('tells a vowel-initial word and a final -i apart (Ahmad/Ahmadi, Saedy/Asadi)', () => {
    expect(findMatchedAuthorshipCascade(mkWork('حامد احمدی'), 'Hamed Ahmad')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('حامد احمدی'), 'Hamed Ahmadi')).toBe(0);
    expect(findMatchedAuthorshipCascade(mkWork('سعید اسدی'), 'Saeed Saedy')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('سعید اسدی'), 'Saeed Asadi')).toBe(0);
  });

  it('reads a final -a written with ye, alef maksura for ye, and a Persian alef before "st"', () => {
    expect(findMatchedAuthorshipCascade(mkWork('مرتضی جمالی'), 'Morteza Jamali')).toBe(0);
    expect(findMatchedAuthorshipCascade(mkWork('على رضا کمالى'), 'Ali Reza Kamali')).toBe(0);
    expect(findMatchedAuthorshipCascade(mkWork('استوارت هال', 'رادنی استارک'), 'Stuart Hall')).toBe(0);
    expect(findMatchedAuthorshipCascade(mkWork('مسعود یوسفی', 'استوارت هال'), 'Stuart Hall')).toBe(1);
  });

  it('needs the long vowels the script writes (Hossein/Hassan, Mahmoud/Mohammad, Nozari/Nazari)', () => {
    expect(findMatchedAuthorshipCascade(mkWork('حسین هاشمی'), 'Hassan Hashemi')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('حسین هاشمی'), 'Hossein Hashemi')).toBe(0);
    expect(findMatchedAuthorshipCascade(mkWork('محمود کرمی'), 'Mohammad Karami')).toBe(-1);
    expect(findMatchedAuthorshipCascade(mkWork('محمود کرمی'), 'Mahmoud Karami')).toBe(0);
    expect(findMatchedAuthorshipCascade(mkWork('حامد نوذری'), 'Hamid Nazari')).toBe(-1);
  });

  it('uses only the profile\'s other names that share two words with its display name', () => {
    // A co-author's name picked up from a wrong work doesn't count.
    const work = mkWork('علی رضا علیزاده');
    expect(findMatchedAuthorshipCascade(work, 'Abouzar Najafi', { alternatives: ['Ali Reza Alizadeh'] })).toBe(-1);
    expect(findMatchedAuthorshipCascade(work, 'Alireza Alizadeh Najafi', { alternatives: ['Ali Reza Alizadeh Najafi'] })).toBe(0);
  });

  it('leaves every earlier rule and a name typed in the Arabic script as they were', () => {
    // A Latin seat the strict rules find still wins.
    expect(findMatchedAuthorshipCascadeDetail(mkWork('سیدہ شمائلہ رباب', 'S. S. R. Rizvi'), NAME))
      .toEqual({ idx: 1, tier: 1, candidateIdxs: [1] });
    // Not for an Arabic-script query (#1562's rules decide those).
    expect(findMatchedAuthorshipCascade(mkWork('Syeda Shumaila Rubab'), 'سیدہ شمائلہ رباب رضوی')).toBe(-1);
  });

  it('does not move a name-search row onto another seat', () => {
    const work = mkWork('Samina Hanjra', 'سیدہ شمائلہ رباب');
    expect(ownerSeatForNameRow(work, 0, NAME)).toBe(0);
  });
});

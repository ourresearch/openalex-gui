import { describe, it, expect, vi } from 'vitest';

vi.mock('@/api', () => ({ api: {} }));
vi.mock('@/apiConfig', () => ({ urlBase: { api: 'https://api.openalex.org' } }));
import { checkLinks, findMissing, acronyms, depositNamesFunder, sameNumber } from '@/grantCuration/linkChecks';
import { fulltextPhrases } from '@/grantCuration/linkEvidence';
import { lookalikeRecords } from '@/grantCuration/funderChecks';

const OX = 'https://openalex.org/';
const fr = (id, name, country, alt = [], crossref) => ({ id: `${OX}${id}`, display_name: name, country_code: country, alternate_titles: alt, ids: crossref ? { crossref } : {} });
const by = (ids, countries = ['CA']) => ids.map((a) => ({ author: { id: `${OX}${a}`, display_name: `Author ${a}` }, countries }));
const work = (id, extra) => ({ id: `${OX}${id}`, display_name: `Work ${id}`, publication_year: 2016, type: 'article', funders: [], awards: [], authorships: by(['A1']), ...extra });
const link = (f) => ({ id: f.id, display_name: f.display_name });

const COUNCIL = fr('F1', 'Natural Sciences and Engineering Research Council of Canada', 'CA', ['NSERC'], '501100000038');
const SKY = fr('F2', 'Universal Sky Research Association', 'US');
const LAKES = fr('F3', 'Lakeside Foundation', 'US');
const LAKES_CA = fr('F4', 'Lakeside Canada', 'CA');
const MINISTRY = fr('F5', 'Miljøministeriet', 'DK', ['Ministry of the Environment']);
const INSTITUTE = fr('F6', 'Institute for Advanced Study of Things', 'CA', ['IAST']);
const PARK = fr('F7', 'Parks Agency', 'CA');
const INNOV = fr('F8', 'Canada Foundation for Innovation', 'CA', ['CFI'], '501100000196');
const funders = Object.fromEntries([COUNCIL, SKY, LAKES, LAKES_CA, MINISTRY, INSTITUTE, PARK, INNOV].map((f) => [f.id.split('/').pop(), f]));

describe('link checks: looks wrong (oxjob #3033)', () => {
  it('derives acronyms and matches deposit names, Funder IDs and grant numbers', () => {
    expect(acronyms(SKY)).toContain('USRA');
    expect(depositNamesFunder({ name: 'Canadian Foundation for Innovation' }, INNOV)).toBe(true);
    expect(depositNamesFunder({ name: 'Something', doi: '10.13039/501100000038' }, COUNCIL)).toBe(true);
    expect(depositNamesFunder({ name: 'Killam Trusts' }, COUNCIL)).toBe(false);
    expect(sameNumber('0752523', 'OCE-0752523')).toBe(true);
    expect(sameNumber('29527-2013', '29527')).toBe(true);
    expect(sameNumber('123', '123')).toBe(false);
  });

  it('flags an acronym collision the deposit leaves out', () => {
    const w = work('W1', { funders: [link(COUNCIL), link(SKY)] });
    const out = checkLinks({ works: [w], funders, deposits: { W1: { source: 'crossref', funders: [{ name: COUNCIL.display_name }] } } });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'F2', kind: 'funder', strong: true });
    expect(out[0].reasons.join(' ')).toMatch(/USRA/);
  });

  it('flags the foreign one of two lookalike funders, not the local one', () => {
    const w = work('W2', { funders: [link(COUNCIL), link(LAKES), link(LAKES_CA)] });
    const out = checkLinks({ works: [w], funders, deposits: { W2: { source: 'crossref', funders: [{ name: COUNCIL.display_name }] } } });
    expect(out.map((s) => s.id)).toEqual(['F3']);
    expect(out[0].strong).toBe(true);
  });

  it('flags a foreign ministry even when the deposit names it', () => {
    const w = work('W3', { funders: [link(MINISTRY)] });
    const out = checkLinks({ works: [w], funders, deposits: { W3: { source: 'crossref', funders: [{ name: 'Miljøministeriet' }] } } });
    expect(out[0]).toMatchObject({ id: 'F5', strong: true });
  });

  it('flags an organization the abstract names as the subject', () => {
    const w = work('W4', { funders: [link(INSTITUTE)], abstract_inverted_index: { Using: [0], the: [1], IAST: [2], as: [3], a: [4], case: [5] } });
    const out = checkLinks({ works: [w], funders, deposits: {} });
    expect(out[0]).toMatchObject({ id: 'F6', strong: true });
  });

  it('marks a lone deposit omission as worth a check, and stays quiet for a recurring local funder', () => {
    const dep = { source: 'crossref', funders: [{ name: COUNCIL.display_name }] };
    const works = [
      work('W5', { funders: [link(COUNCIL), link(PARK)] }),
      work('W6', { funders: [link(COUNCIL), link(INNOV)] }),
      work('W7', { funders: [link(INNOV)] }),
      work('W8', { funders: [link(INNOV)] }),
    ];
    const out = checkLinks({ works, funders, deposits: { W5: dep, W6: dep } });
    expect(out.map((s) => [s.id, s.strong])).toEqual([['F7', false]]);
  });

  it('flags a grant on a work published before it began, unless the deposit gives its number', () => {
    const g = { id: `${OX}G1`, funder_award_id: 'X-2020-1', funder_id: COUNCIL.id };
    const awards = { G1: { ...g, start_year: 2020, end_year: 2024 } };
    const w = work('W9', { publication_year: 2015, funders: [link(COUNCIL)], awards: [g] });
    expect(checkLinks({ works: [w], funders, awards, deposits: {} })[0]).toMatchObject({ kind: 'award', id: 'G1', strong: false });
    const dep = { W9: { source: 'crossref', funders: [{ name: COUNCIL.display_name, award: ['X-2020-1'] }] } };
    expect(checkLinks({ works: [w], funders, awards, deposits: dep })).toEqual([]);
  });
});

describe('link checks: possibly missing (oxjob #3033)', () => {
  const grant = (id, num, f, lead, y0, y1, title = 'Coastal food webs') => ({
    id: `${OX}${id}`, funder_award_id: num, display_name: title, funder: { id: f.id, display_name: f.display_name },
    start_year: y0, end_year: y1, lead_investigator: { author: { id: `${OX}${lead}` } }, investigators: [{ author: { id: `${OX}${lead}` } }],
  });

  it('suggests a funder the deposit names, and reports a name with no record', () => {
    const w = work('W1', { funders: [link(COUNCIL)] });
    const deposits = { W1: { source: 'crossref', funders: [{ name: 'NSERC' }, { name: 'Canadian Foundation for Innovation', award: ['Research Grant'] }, { name: 'City Economic Commission' }] } };
    const out = findMissing({ works: [w], deposits, candidateFunders: funders, resolved: { 'canadian foundation for innovation': INNOV, 'city economic commission': null } });
    expect(out.map((s) => [s.kind, s.id || s.name])).toEqual([['funder', 'F8'], ['unmatched', 'City Economic Commission']]);
  });

  it('suggests full-text funders but not an author institution', () => {
    const uni = fr('F9', 'Northern University', 'CA');
    const w = work('W2', { authorships: [{ author: { id: `${OX}A1` }, institutions: [{ display_name: 'Northern University', country_code: 'CA' }] }] });
    const out = findMissing({ works: [w], fulltextHits: { F8: new Set(['W2']), F9: new Set(['W2']) }, candidateFunders: { F8: INNOV, F9: uni } });
    expect(out.map((s) => s.id)).toEqual(['F8']);
  });

  it("suggests a co-author's grant from a named funder in its years, one per duplicate number", () => {
    const w = work('W3', { publication_year: 2016, funders: [link(COUNCIL)], authorships: by(['A1', 'A2']) });
    const coGrants = [
      grant('G1', 'RG-385921-2009', COUNCIL, 'A2', 2009, 2014),
      grant('G2', '2016-04492', COUNCIL, 'A2', 2021, 2022), // starts after the work: left out
      grant('G3', '29527-2013', INNOV, 'A2', 2013, 2018),
      grant('G4', '29527', INNOV, 'A2', 2013, 2018),
      grant('G5', '777', PARK, 'A9', 2013, 2018), // no author of the work holds it
    ];
    const out = findMissing({ works: [w], coGrants, fulltextHits: { F8: new Set(['W3']) }, candidateFunders: { F8: INNOV } });
    expect(out.filter((s) => s.kind === 'award').map((s) => s.id).sort()).toEqual(['G1', 'G3']);
    expect(out.find((s) => s.id === 'G1').strong).toBe(true);
  });

  it("offers a co-author's grant weakly when the work lists no funder at all", () => {
    const w = work('W4', { publication_year: 2012, display_name: 'Climate change and kelp recruitment', authorships: by(['A1', 'A3']) });
    const other = work('W5', { display_name: 'Spider aggressiveness and temperature', authorships: by(['A1', 'A3']), publication_year: 2010 });
    const corr = work('W6', { display_name: 'Corrigendum to "Climate change and kelp recruitment"', authorships: by(['A1', 'A3']), publication_year: 2012 });
    const g = grant('G6', '0752523', fr('F10', 'Science Agency', 'US'), 'A3', 2008, 2013, 'Ocean climate change and kelp recruitment');
    const late = grant('G7', '1352705', fr('F10', 'Science Agency', 'US'), 'A3', 2013, 2015, 'Kelp recruitment');
    const out = findMissing({ works: [w, other, corr], coGrants: [g, late] });
    expect(out.map((s) => [s.work.id.split('/').pop(), s.id])).toEqual([['W4', 'G6']]);
    expect(out[0].strong).toBe(false);
  });
});

describe('funder-side helpers (oxjob #3033)', () => {
  it('builds full-text phrases', () => {
    expect(fulltextPhrases(INNOV)).toEqual(['Canada Foundation for Innovation', 'Foundation for Innovation']);
    expect(fulltextPhrases(fr('F11', 'Pewter Charitable Trusts', 'US'), { short: true })).toContain('Pewter');
  });
  it('finds lookalike records by ROR or name', () => {
    const mine = { ...INNOV, ids: { ror: 'https://ror.org/000az' } };
    const out = lookalikeRecords(mine, [
      { id: `${OX}F20`, display_name: 'Canada Foundation for Innovation', ids: { ror: 'https://ror.org/000az' }, country_code: 'CA' },
      { id: `${OX}F21`, display_name: 'Foundation for Innovation Elsewhere', ids: {}, country_code: 'FR' },
      { id: INNOV.id, display_name: INNOV.display_name },
    ]);
    expect(out.map((l) => [l.id, l.strong])).toEqual([['F20', true]]);
  });
});

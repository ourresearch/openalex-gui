import { describe, it, expect } from 'vitest';
import { suggestWorks, abstractText, titleKey } from '@/grantCuration/suggestions';

const F = 'https://openalex.org/F1';
const award = {
  id: 'https://openalex.org/G1', display_name: 'Calorie labelling of alcoholic drinks', description: 'Trials of calorie labels on beer and wine',
  funder: { id: F, display_name: 'A Funder' }, start_year: 2020, end_year: 2022,
  topics: [{ id: 'T1', display_name: 'Alcohol policy' }], primary_topic: { subfield: { id: 'S1' } },
  investigators: [{ author: { id: 'https://openalex.org/A2' } }],
};
const w = (id, extra) => ({ id: `https://openalex.org/${id}`, type: 'article', publication_year: 2021, funders: [], awards: [], authorships: [], topics: [], ...extra });

describe('suggestions v0 (oxjob #3033)', () => {
  it('rebuilds abstracts and title keys', () => {
    expect(abstractText({ world: [1], hello: [0] })).toBe('hello world');
    expect(titleKey('Hello, World!')).toBe('hello world');
  });
  it('scores text, topic, funder-without-number and co-investigator, inside the window', () => {
    const works = [
      w('W1', { display_name: 'Calorie labels on alcoholic drinks: a trial', topics: [{ id: 'T1', display_name: 'Alcohol policy' }],
        funders: [{ id: F }], authorships: [{ author: { id: 'https://openalex.org/A2', display_name: 'Co Investigator' } }] }),
      w('W2', { display_name: 'Unrelated fish ecology', publication_year: 2021 }),
      w('W3', { display_name: 'Calorie labels on alcoholic drinks: a trial', publication_year: 2010 }),
    ];
    const out = suggestWorks({ award, works, myAuthorId: 'A9', nowYear: 2026 });
    expect(out.map((s) => s.work.id)).toEqual(['https://openalex.org/W1']);
    expect(out[0].strong).toBe(true);
    expect(out[0].reasons.map((r) => r.kind)).toEqual(expect.arrayContaining(['topic', 'funder', 'coinv', 'window']));
  });
  it('groups versions with the same title and boosts a version of a linked work', () => {
    const works = [
      w('W1', { display_name: 'Labels and wine', type: 'preprint', topics: [{ id: 'T1', display_name: 'x' }] }),
      w('W2', { display_name: 'Labels and wine', topics: [{ id: 'T1', display_name: 'x' }] }),
    ];
    const out = suggestWorks({ award, works, linkedWorks: [{ id: 'W7', display_name: 'Labels and Wine' }], nowYear: 2026 });
    expect(out).toHaveLength(1);
    expect(out[0].versions).toHaveLength(1);
    expect(out[0].reasons[0].kind).toBe('version');
  });
  it('leaves out linked works and skipped types', () => {
    const works = [w('W1', { display_name: 'Calorie labelling of alcoholic drinks', type: 'erratum' }),
      w('W2', { display_name: 'Calorie labelling of alcoholic drinks' })];
    const out = suggestWorks({ award, works, linkedWorks: [{ id: 'https://openalex.org/W2', display_name: 'other' }], nowYear: 2026 });
    expect(out).toEqual([]);
  });
});

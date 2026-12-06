import { describe, it, expect } from 'vitest';
import { openChangesBySlot, openChangeList, latestBySlot, slotKey, parseReportedAward, reportedAwardValue } from '@/grantCuration/curationState';
import { parseFunderIdList, shortFunderId, fullId, normalizeFunderIds } from '@/grantCuration/ids';

const A = 'https://openalex.org/A1';
const row = (id, created, extra) => ({ id, created, entity: 'authors', entity_id: A, property: 'awards', status: 'pending', ...extra });

describe('curationState (oxjob #3033)', () => {
  it('a list property slot is per value', () => {
    expect(slotKey(row('1', 't', { value: 'G1' }))).not.toBe(slotKey(row('2', 't', { value: 'G2' })));
  });
  it('a scalar property slot ignores the value', () => {
    const a = { entity: 'awards', entity_id: 'G1', property: 'amount', value: '1' };
    expect(slotKey(a)).toBe(slotKey({ ...a, value: '2' }));
  });
  it('an add then its undo cancel out', () => {
    const rows = [row('1', '2026-12-01', { action: 'add', value: 'G1' }), row('2', '2026-12-02', { action: 'remove', value: 'G1' })];
    expect(openChangesBySlot(rows, { entity: 'authors', property: 'awards' })).toEqual({});
  });
  it('an applied row resets the slot', () => {
    const rows = [row('1', '2026-12-01', { action: 'add', value: 'G1', status: 'applied' })];
    expect(openChangeList(rows)).toEqual([]);
  });
  it('the newest replace is the open change of a scalar slot', () => {
    const base = { entity: 'awards', entity_id: 'G1', property: 'amount', action: 'replace', status: 'pending' };
    const rows = [{ ...base, id: '1', created: '2026-12-01', value: '10' }, { ...base, id: '2', created: '2026-12-02', value: '20' }];
    const list = openChangeList(rows, { entity: 'awards' });
    expect(list).toHaveLength(1);
    expect(list[0].value).toBe('20');
  });
  it('latestBySlot keeps the newest row whatever its status', () => {
    const rows = [row('1', '2026-12-01', { property: 'award_reviews', action: 'add', value: 'G1', status: 'applied' }),
      row('2', '2026-12-05', { property: 'award_reviews', action: 'add', value: 'G1' })];
    expect(Object.values(latestBySlot(rows, { property: 'award_reviews' }))[0].id).toBe('2');
  });
  it('a reported award serializes the same way every time and parses back', () => {
    const v = reportedAwardValue({ funder: 'https://openalex.org/F1', number: ' AB-1 ', title: 'T' });
    expect(v).toBe('{"funder":"https://openalex.org/F1","number":"AB-1","title":"T"}');
    expect(parseReportedAward(v).number).toBe('AB-1');
    expect(reportedAwardValue({ funder: 'https://openalex.org/F1', number: 'AB-1', title: ' ' })).toBe('{"funder":"https://openalex.org/F1","number":"AB-1"}');
    expect(parseReportedAward('not json')).toBeNull();
  });
});

describe('funder ids', () => {
  it('parses any list of F ids', () => {
    expect(parseFunderIdList('F1, https://openalex.org/f22 x F1')).toEqual(['https://openalex.org/F1', 'https://openalex.org/F22']);
    expect(shortFunderId('https://openalex.org/F9')).toBe('F9');
    expect(fullId('F9')).toBe('https://openalex.org/F9');
  });
  it('the store keeps canonical funder ids, and nothing for a missing field', () => {
    expect(normalizeFunderIds(['F1', 'https://openalex.org/F1', 'x'])).toEqual(['https://openalex.org/F1']);
    expect(normalizeFunderIds(undefined)).toEqual([]);
  });
});

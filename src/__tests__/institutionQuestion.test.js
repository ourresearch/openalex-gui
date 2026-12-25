// oxjob #4031: a new account says which institution it's with before going on.
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/api', () => ({ api: { getUrl: vi.fn() } }));
import { asksInstitutionFirst } from '@/router/institutionGate';
import { afterQuestion, isPastQuestion, markPastQuestion } from '@/institutionQuestion';
import { searchInstitutions, shortInstitutionId } from '@/components/User/institutionAnswer.js';

const newcomer = { id: 'user-1', institutionNeeded: true, impersonatingUserId: null };

describe('asksInstitutionFirst', () => {
  it('stops a new account on ordinary pages, the connector consent page included', () => {
    for (const name of ['Home', 'Serp', 'settings-api-key', 'OAuthConsent', undefined]) {
      expect(asksInstitutionFirst({ name }, newcomer)).toBe(true);
    }
  });
  it('leaves the question itself, log-in pages, policy and support open', () => {
    for (const name of ['WelcomeInstitution', 'Login', 'Magic-token', 'VerifyEmail', 'OrcidCallback', 'Privacy', 'Terms', 'Support']) {
      expect(asksInstitutionFirst({ name }, newcomer)).toBe(false);
    }
  });
  it('never stops anyone else: signed out, answered, or staff viewing an account', () => {
    expect(asksInstitutionFirst({ name: 'Home' }, { ...newcomer, id: '' })).toBe(false);
    expect(asksInstitutionFirst({ name: 'Home' }, { ...newcomer, institutionNeeded: false })).toBe(false);
    expect(asksInstitutionFirst({ name: 'Home' }, { ...newcomer, impersonatingUserId: 'user-2' })).toBe(false);
    expect(asksInstitutionFirst({ name: 'Home' }, undefined)).toBe(false);
  });
});

describe('searchInstitutions', () => {
  const row = (n, name) => ({ id: `https://openalex.org/I${n}`, display_name: name, hint: 'Somewhere' });
  it('stops at autocomplete when it finds enough', async () => {
    const get = vi.fn(async () => ({ results: [row(1, 'A'), row(2, 'B'), row(3, 'C')] }));
    expect((await searchInstitutions('utrecht', get)).map((r) => r.id)).toEqual(['I1', 'I2', 'I3']);
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('tops up from the full search, without repeats, for a name in another script', async () => {
    const get = vi.fn(async (path) => path.startsWith('/autocomplete')
      ? { results: [row(1, 'A')] }
      : { results: [{ ...row(1, 'A') }, { id: 'https://openalex.org/I9', display_name: 'The University of Tokyo', geo: { city: 'Tokyo', country: 'Japan' } }] });
    const rows = await searchInstitutions('東京大学', get);
    expect(rows).toEqual([{ id: 'I1', name: 'A', place: 'Somewhere' }, { id: 'I9', name: 'The University of Tokyo', place: 'Tokyo, Japan' }]);
    expect(get.mock.calls[1][0]).toContain(encodeURIComponent('東京大学'));
  });
  it('tells a search that is down from one that finds nothing, and skips one-letter text', async () => {
    const get = vi.fn(async () => { throw new Error('down'); });
    await expect(searchInstitutions('utrecht', get)).rejects.toThrow('unavailable');
    expect(await searchInstitutions('zzyzx', async () => ({ results: [] }))).toEqual([]);
    expect(await searchInstitutions('u', get)).toEqual([]);
    expect(get).toHaveBeenCalledTimes(2);
  });
});

it('reads an institution id in either form', () => {
  expect(shortInstitutionId('https://openalex.org/I193662353')).toBe('I193662353');
  expect(shortInstitutionId('I5')).toBe('I5');
  expect(shortInstitutionId('https://openalex.org/A5')).toBe(null);
});

it('remembers, for this account and this tab only, who has been past the question', () => {
  const kept = {};
  const storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  expect(isPastQuestion('user-1', storage)).toBe(false);
  markPastQuestion('user-1', storage);
  expect(isPastQuestion('user-1', storage)).toBe(true);
  expect(isPastQuestion('user-2', storage)).toBe(false);
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  markPastQuestion('user-1', blocked);
  expect(isPastQuestion('user-1', blocked)).toBe(false);
});

it('never sends anyone back to the question itself', () => {
  expect(afterQuestion('/welcome/institution?redirect=/welcome/institution')).toBe('/');
  expect(afterQuestion('/oauth/consent?client_id=x&state=y')).toBe('/oauth/consent?client_id=x&state=y');
});

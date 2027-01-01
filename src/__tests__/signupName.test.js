import { describe, it, expect, vi } from 'vitest';

vi.mock('@/api', () => ({ api: {} }));
import { fullName } from '@/components/User/signupName.js';
import { copy, settingsNote } from '@/components/User/institutionAnswer.js';

describe('the name from the two sign-up boxes (#4381)', () => {
  it('joins first and last name', () => {
    expect(fullName('David', 'Kim')).toBe('David Kim');
    expect(fullName('  María  del Carmen ', ' García  López ')).toBe('María del Carmen García López');
  });

  it('does not repeat a last name already typed in the first box', () => {
    expect(fullName('David Kim', 'kim')).toBe('David Kim');
    expect(fullName('Joaquim', 'Kim')).toBe('Joaquim Kim');
    expect(fullName('Kim', 'Kim')).toBe('Kim Kim');
  });

  it('works for someone with one name', () => {
    expect(fullName('Suharto', '')).toBe('Suharto');
    expect(fullName(undefined, undefined)).toBe('');
  });
});

describe('the institution screen (#4381)', () => {
  it('says the answer goes on the author profile, in Jason\'s words', () => {
    expect(copy.why).toBe("We'll show this on your author profile.");
  });

  it('keeps the old promise in settings for answers given under it', () => {
    const at = (answered_at, answer = 'institution') => settingsNote({ answer, answered_at });
    expect(at('2026-12-28T10:00:00.123456')).toBe(copy.settingsWhy);
    expect(at('2027-01-02T11:59:59')).toBe(copy.settingsWhy);
    expect(at(null)).toBe(copy.settingsWhy);
    expect(at('2027-01-02T12:00:00')).toBe(copy.why);
    expect(at('2027-03-01T10:00:00+00:00')).toBe(copy.why);
  });

  it('never says a missing or typed-in institution goes on the profile', () => {
    expect(settingsNote({ answer: 'none', answered_at: '2027-03-01T10:00:00' })).toBe(copy.settingsWhy);
    expect(settingsNote({ answer: 'not_listed', answered_at: '2027-03-01T10:00:00' })).toBe(copy.settingsWhy);
    expect(settingsNote(null)).toBe(copy.why);
  });
});

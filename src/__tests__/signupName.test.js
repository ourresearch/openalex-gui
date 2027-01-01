import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/api', () => ({ api: {} }));
import { fullName } from '@/components/User/signupName.js';
import { copy, settingsNote, answerToShow } from '@/components/User/institutionAnswer.js';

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
  it('says the answer goes on the author profile, in one short line', () => {
    expect(copy.why).toBe("We'll show this on your author profile.");
  });

  it('marks an answer given under those words, and only adds the mark', () => {
    expect(answerToShow({ answer: 'institution', id: 'I1' })).toEqual({ answer: 'institution', id: 'I1', shown: true });
    expect(answerToShow({ answer: 'none' })).toEqual({ answer: 'none', shown: true });
  });

  it('keeps the old promise in settings for answers given under it, whatever their date', () => {
    expect(settingsNote({ answer: 'institution', answered_at: '2026-12-28T10:00:00' })).toBe(copy.settingsWhy);
    expect(settingsNote({ answer: 'institution', shown: false, answered_at: '2027-03-01T10:00:00' })).toBe(copy.settingsWhy);
    expect(settingsNote({ answer: 'institution', shown: null })).toBe(copy.settingsWhy);
    expect(settingsNote({ answer: 'institution', shown: true })).toBe(copy.why);
  });

  it('never says a missing or typed-in institution goes on the profile', () => {
    expect(settingsNote({ answer: 'none', shown: true })).toBe(copy.settingsWhy);
    expect(settingsNote({ answer: 'not_listed', shown: true })).toBe(copy.settingsWhy);
    expect(settingsNote(null)).toBe(copy.why);
  });
});

// A page that saves an answer must say it is shown, and say so to users-api: the two go together.
describe.each(['src/views/WelcomeInstitution.vue', 'src/components/User/InstitutionSettingsRow.vue'])('%s', (file) => {
  it('shows the wording and sends the mark', () => {
    const source = readFileSync(file, 'utf8');
    expect(source).toContain('{{ copy.why }}');
    expect(source).toContain("dispatch('user/saveInstitutionAnswer', answerToShow(body))");
  });
});

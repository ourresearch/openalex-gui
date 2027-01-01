import { describe, it, expect, vi } from 'vitest';

vi.mock('@/api', () => ({ api: {} }));
import { fullName } from '@/components/User/signupName.js';
import { copy } from '@/components/User/institutionAnswer.js';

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
  it('keeps the privacy promise and does not explain why we ask', () => {
    expect(copy.why).toBe("Your answer isn't shown publicly.");
  });
});

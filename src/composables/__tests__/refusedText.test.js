import { describe, expect, it } from 'vitest';
import { refusedText } from '@/composables/useCurationDescriptor';

const KEPT = 'The researcher added this work to their profile, so only they can take it off.';

describe('refusedText', () => {
  it('says each reason once', () => {
    expect(refusedText([{ error: KEPT }, { error: KEPT }])).toBe(`2 couldn't be submitted. ${KEPT}`);
  });
  it('names at most two reasons, and copes with none', () => {
    expect(refusedText([{ error: 'A.' }, { error: 'B.' }, { error: 'C.' }])).toBe("3 couldn't be submitted. A. B.");
    expect(refusedText([{}])).toBe("1 couldn't be submitted.");
  });
});

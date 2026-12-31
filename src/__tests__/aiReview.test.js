// oxjob #2481: a review with a software agent among its authors reads "AI review, read with
// caution" on its own page, in search results and in the reviewed work's list of reviews.
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { AI_REVIEW_LABEL, SIGNED_AI_REVIEWS, hasAiAuthor, isAiReview, isByAi } from '@/aiReview';
import { reviewRows } from '@/workReviews';

vi.mock('@/aiReviewIds.json', () => ({ default: ['W42'] }));

const agent = { author: { id: 'https://openalex.org/A5', display_name: 'AIRev 1', type: 'software-agent' } };
const person = { author: { id: 'https://openalex.org/A6', display_name: 'Ada Li', type: null } };

describe('AI reviews (#2481)', () => {
  it('a peer or book review with an agent author is one, alone or beside a person', () => {
    expect(isAiReview({ type: 'peer-review', authorships: [agent] })).toBe(true);
    expect(isAiReview({ type: 'https://openalex.org/work-types/book-review', authorships: [person, agent] })).toBe(true);
  });

  it('a review by people, or an AI-written work that is no review, is not', () => {
    expect(isAiReview({ type: 'peer-review', authorships: [person] })).toBe(false);
    expect(isAiReview({ type: 'preprint', authorships: [agent] })).toBe(false);
    expect(isAiReview({ type: 'peer-review' })).toBe(false);
    expect(isAiReview(null)).toBe(false);
    expect(hasAiAuthor({ authorships: [{ author: { type: 'https://openalex.org/author-types/software-agent' } }] })).toBe(true);
  });

  it('an audit people signed and an AI ran is one, whatever its type, on its page and in the list', () => {
    const audit = { id: 'https://openalex.org/W7225252590', type: 'preprint', authorships: [person] };
    expect(isAiReview(audit)).toBe(true);
    expect(isByAi(audit)).toBe(true);
    expect(isByAi({ id: 'https://openalex.org/W41', type: 'preprint', authorships: [person] })).toBe(false);
    expect(reviewRows(['W7225252590', 'W1'], { results: [{ ...audit, display_name: 'BARS' }] }).map((r) => r.byAi)).toEqual([true, false]);
    // the lookup answered nothing for it: the row stays, and so does its label
    expect(reviewRows(['W7225252590'], null)[0].byAi).toBe(true);
    expect([...SIGNED_AI_REVIEWS].every((id) => /^W\d+$/.test(id))).toBe(true);
  });

  it('one the daily reading found is one too (aiReviewIds.json)', () => {
    const found = { id: 'https://openalex.org/W42', type: 'article', authorships: [person] };
    expect(isAiReview(found)).toBe(true);
    expect(isByAi(found)).toBe(true);
    expect(isAiReview({ ...found, id: 'https://openalex.org/W421' })).toBe(false);
    const real = JSON.parse(readFileSync('src/aiReviewIds.json', 'utf8'));
    expect(real.every((id) => /^W\d+$/.test(id))).toBe(true);
  });

  it('says what it is and how to read it', () => {
    expect(AI_REVIEW_LABEL).toBe('AI review, read with caution');
  });
});

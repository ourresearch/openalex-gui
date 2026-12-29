// oxjob #2481: a review with a software agent among its authors reads "AI review, read with
// caution" on its own page, in search results and in the reviewed work's list of reviews.
import { describe, it, expect } from 'vitest';
import { AI_REVIEW_LABEL, hasAiAuthor, isAiReview } from '@/aiReview';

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

  it('says what it is and how to read it', () => {
    expect(AI_REVIEW_LABEL).toBe('AI review, read with caution');
  });
});

import { describe, it, expect } from 'vitest';
import { classify, inScope, summarize, monthsBetween, dueDate, normalizePolicy } from '@/grantCuration/compliance';

const now = new Date('2026-12-06T12:00:00Z');
const policy = { embargo_months: 6, licenses: ['cc-by'], require_repository: true, applies_from: '2022-01-01', types: ['article'] };
const work = (extra) => ({ type: 'article', publication_date: '2025-01-10', locations: [], awards: [], ...extra });
const repoCcBy = { is_oa: true, license: 'cc-by', source: { type: 'repository' } };

describe('compliance (oxjob #3033)', () => {
  it('counts months and the embargo end', () => {
    expect(monthsBetween('2026-06-06', now)).toBe(6);
    expect(monthsBetween('2026-06-07', now)).toBe(5);
    expect(dueDate('2026-01-31', 1)).toBe('2026-03-03');
  });
  it('compliant when an open copy meets the licence and repository rules', () => {
    expect(classify(work({ locations: [repoCcBy] }), policy, now).status).toBe('compliant');
  });
  it('non-compliant when open copies miss the rules past the embargo', () => {
    const w = work({ locations: [{ is_oa: true, license: 'cc-by-nc', source: { type: 'journal' } }] });
    expect(classify(w, policy, now).status).toBe('non_compliant');
  });
  it('overdue with no open copy past the embargo, not yet due inside it', () => {
    expect(classify(work(), policy, now).status).toBe('overdue');
    expect(classify(work({ publication_date: '2026-10-01' }), policy, now).status).toBe('not_yet_due');
  });
  it('applies by grant start date, falling back to publication date', () => {
    const w = work({ awards: [{ id: 'https://openalex.org/G1', funder_id: 'https://openalex.org/F1' }], publication_date: '2023-01-01' });
    expect(inScope(w, policy, { funderId: 'F1', awardStarts: { G1: '2020-01-01' } })).toBe(false);
    expect(inScope(w, policy, { funderId: 'F1', awardStarts: { G1: '2022-05-01' } })).toBe(true);
    expect(inScope(w, policy, { funderId: 'F1' })).toBe(true);
    expect(inScope(work({ type: 'dataset' }), policy)).toBe(false);
  });
  it('summarizes into lists', () => {
    const s = summarize([work({ locations: [repoCcBy] }), work(), work({ type: 'book' })], policy, {}, now);
    expect(s.compliant).toHaveLength(1);
    expect(s.overdue).toHaveLength(1);
    expect(s.out_of_scope).toBe(1);
    expect(normalizePolicy(null).embargo_months).toBe(6);
  });
});

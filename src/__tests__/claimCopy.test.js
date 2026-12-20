import { describe, it, expect } from 'vitest';
import {
  copy, reasonText, claimView, showFastestFix, orcidAuthorizeUrl, orcidAutoClaim, bareOrcid, sameOrcid,
} from '@/components/Entity/claimCopy.js';

describe('claim copy (oxjob #1466)', () => {
  const ctx = { email: 'ana.silva@gmail.com', link: 'https://x.org/me' };

  it('has a reason for every users-api feedback code', () => {
    for (const code of ['no_link', 'unreachable', 'email_not_found', 'self_made', 'email_not_contact', 'cant_tell', 'profile_gone',
      'page_only', 'not_on_profile', 'merged_profile', 'already_owned', 'institution_email_unclear', 'could_not_check']) {
      const t = reasonText(code, ctx);
      expect(t.length).toBeGreaterThan(40);
      expect(t).not.toContain('undefined');
    }
    expect(reasonText('email_not_found', ctx)).toContain('ana.silva@gmail.com');
    expect(reasonText('self_made', ctx)).toMatch(/^https:\/\/x\.org\/me is a kind of page/);
    expect(reasonText('mystery', ctx)).toContain('support@openalex.org');
    expect(reasonText('profile_gone', ctx)).toContain('claim that one');
  });

  it('offers the university-email tip only where it can help (oxjob #1762)', () => {
    expect(showFastestFix('page_only')).toBe(true);
    expect(showFastestFix(undefined)).toBe(true);
    for (const code of ['merged_profile', 'already_owned', 'institution_email_unclear']) expect(showFastestFix(code)).toBe(false);
  });

  it('offers to check a university email the account already has (oxjob #3382)', () => {
    expect(copy.checkEmail.body('v1234@dac.unicamp.br')).toContain('v1234@dac.unicamp.br');
    expect(reasonText('no_link', ctx)).toMatch(/^Your email alone does not show that this profile is yours/);
  });

  it('picks the claim window screen', () => {
    const c = (decision, author_id = 'https://openalex.org/A1') => ({ decision, author_id });
    expect(claimView({ claim: null, eligibility: 'instant', authorId: 'A1' })).toBe('instant');
    expect(claimView({ claim: null, eligibility: 'review', authorId: 'A1' })).toBe('form');
    expect(claimView({ claim: c('pending'), eligibility: 'review', authorId: 'a1' })).toBe('checking');
    expect(claimView({ claim: c('needs_evidence'), eligibility: 'review', authorId: 'A1' })).toBe('needs_evidence');
    // A needs_evidence claim on another profile: this profile shows the form.
    expect(claimView({ claim: c('needs_evidence', 'A2'), eligibility: 'review', authorId: 'A1' })).toBe('form');
  });

  it('builds the ORCID authorize URL', () => {
    const u = new URL(orcidAuthorizeUrl({ clientId: 'APP-X', origin: 'https://openalex.org', state: 'abc123' }));
    expect(u.searchParams.get('scope')).toBe('/authenticate');
    expect(u.searchParams.get('redirect_uri')).toBe('https://openalex.org/orcid-callback');
    expect(u.searchParams.get('state')).toBe('abc123');
    // Every trip carries a one-time state (orcidAuth.js, #2538); a bare URL is a bug.
    expect(() => orcidAuthorizeUrl({ origin: 'https://openalex.org' })).toThrow();
  });

  it('shows the one-click ORCID screen when the linked iD is on the profile (#1475)', () => {
    expect(claimView({ claim: null, eligibility: 'review', authorId: 'A1', orcidMatch: true })).toBe('orcid');
    // A university email still wins; an answered claim still shows its answer.
    expect(claimView({ claim: null, eligibility: 'instant', authorId: 'A1', orcidMatch: true })).toBe('instant');
    expect(claimView({ claim: { decision: 'pending', author_id: 'A1' }, eligibility: 'review', authorId: 'A1', orcidMatch: true })).toBe('checking');
  });

  it('offers the one-click ORCID screen after a claim was sent back, once the profile shows the linked iD (#3773)', () => {
    const sentBack = { decision: 'needs_evidence', author_id: 'https://openalex.org/A1' };
    expect(claimView({ claim: sentBack, eligibility: 'review', authorId: 'A1', orcidMatch: true })).toBe('orcid');
    expect(claimView({ claim: sentBack, eligibility: 'review', authorId: 'A1', orcidMatch: false })).toBe('needs_evidence');
    // An approved claim still shows its answer.
    expect(claimView({ claim: { decision: 'approved', author_id: 'A1' }, eligibility: 'review', authorId: 'A1', orcidMatch: true })).toBe('approved');
  });

  it('compares ORCID iDs in any shape', () => {
    expect(bareOrcid('https://orcid.org/0000-0002-1825-009x')).toBe('0000-0002-1825-009X');
    expect(sameOrcid('0000-0002-1825-0097', 'https://orcid.org/0000-0002-1825-0097')).toBe(true);
    expect(sameOrcid('', '')).toBe(false);
    expect(sameOrcid(null, '0000-0002-1825-0097')).toBe(false);
  });

  it('says "Link your ORCID" in the claim window and in Settings', () => {
    expect(copy.orcid.button).toBe('Link your ORCID');
    // One verb for the concept everywhere; Settings uses the short form.
    expect(copy.orcidSettings.linkButton).toBe('Link ORCID');
    expect(copy.orcid.button).toMatch(/^Link /);
  });

  it('claims the linked iD\'s profile automatically after linking (#1475)', () => {
    const ids = ['https://openalex.org/A1', 'https://openalex.org/A2'];
    expect(orcidAutoClaim({ authorId: null, claim: null, profileIds: ids })).toBe('A1');
    expect(orcidAutoClaim({ authorId: null, claim: null, profileIds: [] })).toBe(null);
    // Already has a profile: never replaced.
    expect(orcidAutoClaim({ authorId: 'https://openalex.org/A9', claim: null, profileIds: ids })).toBe(null);
    // A pending claim on that profile is left to the verifier.
    expect(orcidAutoClaim({ authorId: null, claim: { decision: 'pending', author_id: 'https://openalex.org/a1' }, profileIds: ids })).toBe(null);
    // A claim sent back, or pending on another profile, gives way to the iD's profile.
    expect(orcidAutoClaim({ authorId: null, claim: { decision: 'needs_evidence', author_id: 'A1' }, profileIds: ids })).toBe('A1');
    expect(orcidAutoClaim({ authorId: null, claim: { decision: 'pending', author_id: 'A7' }, profileIds: ids })).toBe('A1');
  });
});

// The organization usage report (oxjob #3827): the words and the yearly sums, and who sees the page.
import { describe, expect, it } from 'vitest';
import { count, periodLabel, usd, yearSummary } from '@/usageReport';
import { canSeeUsageReport, roleOptionsFor, roleTitle } from '@/organizationRoles';

const month = (m, extra = {}) => {
    const [y, n] = m.split('-').map(Number);
    return { from: `${m}-01`, to: `${m}-${new Date(Date.UTC(y, n, 0)).getUTCDate()}`, ...extra };
};

describe('usageReport', () => {
    it('names a period the way a person would', () => {
        expect(periodLabel(month('2026-11'))).toBe('Nov 2026');
        expect(periodLabel({ from: '2026-10-01', to: '2026-12-31' })).toBe('Oct to Dec 2026');
        expect(periodLabel({ from: '2026-11-01', to: '2027-01-31' })).toBe('Nov 2026 to Jan 2027');
        expect(periodLabel({ from: '2026-10-09', to: '2026-10-31' })).toBe('9 Oct 2026 to 31 Oct 2026');
        expect(periodLabel({ from: '2028-02-01', to: '2028-02-29' })).toBe('Feb 2028');
    });

    it('writes numbers and dollars', () => {
        expect([count(1234567), count(null), usd(1234.5), usd(0.002), usd(0)])
            .toEqual(['1,234,567', '0', '$1,234.50', 'under $0.01', '$0.00']);
    });

    it('adds up only finished months and only figures that are shown', () => {
        const months = ['2026-10', '2026-11', '2026-12'].map((m) => month(m, { requests: 10, usd: 1, affiliation_fixes: 2, so_far: false }));
        const report = {
            plan_use: { months: [...months, month('2027-01', { requests: 999, usd: 999, affiliation_fixes: 999, so_far: true })] },
            people_use: {
                website: [
                    { from: '2026-10-01', to: '2026-11-30', status: 'shown', people: 6, searches: 20, work_views: 9, unique_works: 8, estimated: true },
                    { ...month('2026-12'), status: 'too_few', estimated: false }],
                personal_keys: [{ ...month('2026-10'), status: 'none', people: 0, api_requests: 0 }],
            },
        };
        const year = yearSummary(report);
        expect(year).toMatchObject({ from: '2026-10-01', to: '2026-12-31', requests: 30, usd: 3, affiliation_fixes: 6 });
        expect(year.website).toMatchObject({ shown: true, searches: 20, most_people: 6, estimated: true, waiting: ['Dec 2026'], to: '2026-11-30' });
        expect(year.personal_keys).toMatchObject({ shown: false, api_requests: 0 });
        expect(yearSummary({ plan_use: { months: [] }, people_use: {} })).toBeNull();
    });

    it('covers at most the last twelve months', () => {
        const months = Array.from({ length: 15 }, (_, i) => month(`${2026 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`,
            { requests: 1, usd: 0, affiliation_fixes: 0, so_far: false }));
        expect(yearSummary({ plan_use: { months }, people_use: {} })).toMatchObject({ months: 12, requests: 12, from: '2026-04-01', to: '2027-03-31' });
    });
});

describe('who sees it', () => {
    const user = (organizationRole, extra = {}) => ({ organizationId: 'o', organizationRole, features: { usage_report: true }, ...extra });
    it('owners, usage viewers and site admins, only with the feature', () => {
        expect(['owner', 'usage_viewer', 'curator', 'member', null].map((r) => canSeeUsageReport(user(r)))).toEqual([true, true, false, false, false]);
        expect(canSeeUsageReport(user(null, { isAdmin: true, organizationId: null }))).toBe(true);
        expect(canSeeUsageReport(user('owner', { features: {} }))).toBe(false);
        expect(canSeeUsageReport(user('owner', { organizationId: null }))).toBe(false);
        expect(canSeeUsageReport(undefined)).toBe(false);
    });
    it('the role is offered only with the feature, and always has a name', () => {
        expect(roleOptionsFor({}).map((r) => r.value)).toEqual(['owner', 'curator', 'member']);
        expect(roleOptionsFor({ usage_report: true }).map((r) => r.value)).toContain('usage_viewer');
        expect([roleTitle('usage_viewer'), roleTitle('owner'), roleTitle(null)]).toEqual(['Usage viewer', 'Owner', 'Member']);
    });
});

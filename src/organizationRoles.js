// What a member of an organization can be. 'usage_viewer' (oxjob #3827) sees the organization's usage report and today's
// budget, never its keys or member list; owners can give it while users-api says their account has the report.
const ROLES = [
    { title: 'Owner', value: 'owner' },
    { title: 'Curator', value: 'curator' },
    { title: 'Member', value: 'member' },
];
const USAGE_VIEWER = { title: 'Usage viewer', value: 'usage_viewer' };

export const roleOptionsFor = (features) => (features?.usage_report ? [...ROLES, USAGE_VIEWER] : ROLES);

export const roleTitle = (role) => [...ROLES, USAGE_VIEWER].find((r) => r.value === role)?.title || 'Member';

// Who may open the report (users-api decides again): the feature is on, and an owner, a usage viewer or a site admin.
export const canSeeUsageReport = (user) => !!user?.features?.usage_report
    && (!!user.isAdmin || (!!user.organizationId && ['owner', 'usage_viewer'].includes(user.organizationRole)));

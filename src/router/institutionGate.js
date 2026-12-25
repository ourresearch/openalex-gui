// Which pages wait for a new account's answer to "which institution are you with?" (oxjob #4031): all of them, except
// the question itself, the pages that finish a log-in, and the ones a person may need to read or ask for help first.
const OPEN_ROUTES = new Set([
    'WelcomeInstitution', 'Login', 'Signup', 'Magic-token', 'ReviewerLogin', 'OrcidCallback', 'VerifyEmail',
    'Privacy', 'Terms', 'Support',
]);

export function asksInstitutionFirst(to, user) {
    return !!user?.institutionNeeded
        && !!user.id
        && !user.impersonatingUserId
        && !OPEN_ROUTES.has(to.name);
}

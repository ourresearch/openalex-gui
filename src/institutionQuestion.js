// The institution question a new account answers once (oxjob #4031): who has been past it, and where they go next.

// Who has been past the question in this tab: answered, or let through because we couldn't save. Kept in the tab's
// session storage, so neither a reload nor a /users/me that was already on its way asks them again.
const PAST_KEY = 'institutionQuestionPast';
export function markPastQuestion(userId, storage) {
  // Reading window.sessionStorage can itself throw, so it stays inside the try.
  try { (storage || window.sessionStorage).setItem(PAST_KEY, userId || ''); } catch { /* storage blocked: they may be asked again */ }
}
export function isPastQuestion(userId, storage) {
  try { return !!userId && (storage || window.sessionStorage).getItem(PAST_KEY) === userId; } catch { return false; }
}

// Where to go after the question: never back to the question itself.
export function afterQuestion(path) {
  return /^\/welcome(\/|\?|#|$)/.test(path || '') ? '/' : (path || '/');
}

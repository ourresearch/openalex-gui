// When a daily API budget refills (oxjob #3584). Each budget has its own time of day, so read /rate-limit's resets_at;
// before that field carried it (or when it is missing), budgets refilled at midnight UTC.
export function budgetReset(resetsAt, now = new Date()) {
    let at = resetsAt ? new Date(resetsAt) : null;
    if (!at || isNaN(at.getTime())) {
        at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    }
    const diffMs = Math.max(0, at - now);
    const clock = `${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")} UTC`;
    return {
        clock,
        hours: Math.floor(diffMs / (1000 * 60 * 60)),
        minutes: Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60)),
    };
}

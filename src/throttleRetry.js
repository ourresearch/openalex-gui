// The API's per-second throttles (one semantic search a second, broad boolean
// searches, the burst cap) answer 429 with a Retry-After of about a second; the
// daily credit limit answers 429 with a Retry-After of hours (until the caller's daily reset).
// Kyle, 2026-10-16: one semantic search on the SERP failed because the page itself
// fetched twice within the second. A short throttle is worth waiting out; a daily limit is not.

export const SHORT_THROTTLE_MAX_SECONDS = 2;

// Milliseconds the API asks us to wait, or null when the error isn't a short throttle.
export function shortThrottleWaitMs(response) {
    if (response?.status !== 429) return null;
    const headers = response.headers || {};
    const raw = response.data?.retryAfter
        ?? headers["retry-after"]
        ?? (typeof headers.get === "function" ? headers.get("retry-after") : undefined);
    if (raw === undefined || raw === null || raw === "") return null;
    const seconds = Number(raw);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > SHORT_THROTTLE_MAX_SECONDS) return null;
    return Math.max(seconds, 0.25) * 1000;
}

// How far apart to resend requests a per-second limit refused: the rate the API states in
// the 429 (perSecondLimit), else its Retry-After. (Retry-After is rounded up to a whole
// second, so for most limits the stated rate is quicker.)
export function shortThrottleSpacingMs(response) {
    const wait = shortThrottleWaitMs(response);
    const perSecond = Number(response?.data?.perSecondLimit);
    return wait !== null && perSecond > 0 ? 1000 / perSecond : wait;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The queue for requests a per-second limit refused. One results page sends its list and its
// side panels together; the API lets one through, and every other is told to come back after
// the same second. When each waited that second by itself they all came back together and all
// but one was refused again, so people saw an error instead of their results (oxjob #4036).
// Here they go one at a time, `spacingMs` apart, those marked `first` (the results list)
// before the rest. turn() resolves when it is that request's turn to be sent.
export function createThrottleQueue({ wait = sleep } = {}) {
    const waiting = [];
    let running = false;

    async function run() {
        running = true;
        while (waiting.length) {
            await wait(Math.max(...waiting.map((w) => w.spacingMs)));
            // picked after the wait, so a results list that joined meanwhile still goes first
            const next = Math.max(0, waiting.findIndex((w) => w.first));
            waiting.splice(next, 1)[0].go();
        }
        running = false;
    }

    return {
        turn(spacingMs, { first = false } = {}) {
            return new Promise((go) => {
                waiting.push({ spacingMs, first, go });
                if (!running) run();
            });
        },
    };
}

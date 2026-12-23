// Usage reports for subscribing organizations (oxjob #3827): telling users-api that a signed-in member of an organization
// searched or opened a work page. One small POST with 'search' or 'work' and which work; never what was searched for.
//
// The site says so itself because the API's log can't: work pages are rendered on our server, and the log shows calls,
// not searches. Nothing is sent for signed-out visitors, bots or accounts without users-api's features.count_use, and
// nothing waits on it: a failed note is dropped.
//
// What counts (the library standard's rules): a search is a new set of results, so paging, re-sorting and regrouping
// the same results don't count, and neither does the same search or work again within 30 seconds (a reload).

import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import store from '@/store';

export const RELOAD_MS = 30 * 1000;
const MEMORY_KEY = 'usageCounted';   // sessionStorage: this tab's last 30 seconds, so a reload is recognized

// What is remembered of a search: enough to recognize it again, not to read it (FNV-1a, 32 bits).
function fingerprint(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return (hash >>> 0).toString(36);
}

export function createUsageCounter({ isOn, send, now = Date.now, memory }) {
    let lastResponse = null;
    let lastSearch = {};

    function again(what) {
        const t = now();
        let seen = {};
        try { seen = JSON.parse(memory.getItem(MEMORY_KEY)) || {}; } catch { /* unreadable or blocked: start afresh */ }
        const recent = Object.fromEntries(Object.entries(seen).filter(([, at]) => t - at <= RELOAD_MS));
        try { memory.setItem(MEMORY_KEY, JSON.stringify({ ...recent, [what]: t })); } catch { /* full or blocked */ }
        return what in recent;
    }

    async function note(kind, what, item) {
        try {
            if (!(await isOn()) || again(`${kind} ${what}`)) return;
            await send(item ? { kind, item } : { kind });
        } catch { /* dropped */ }
    }

    return {
        // A list response the results page just showed.
        async noteSearch(resp) {
            const query = resp?.meta?.x_query?.oqo;
            if (!query || resp === lastResponse) return;     // the same response shown again (Back from a record)
            lastResponse = resp;
            const whole = fingerprint(JSON.stringify(query));
            const { sort_by, group_by, ...results } = query; // eslint-disable-line no-unused-vars
            const set = fingerprint(JSON.stringify(results));
            const sameResultsRearranged = set === lastSearch.set && whole !== lastSearch.whole;
            lastSearch = { set, whole };
            if (resp.meta.page > 1 || sameResultsRearranged) return;
            await note('search', set);
        },
        // A record shown on its page or in the drawer. Only works count.
        async noteRecord(id) {
            const work = /(?:^|\/)(W\d+)$/i.exec(id || '')?.[1].toUpperCase();
            if (work) await note('work', work, work);
        },
    };
}

export const usageCounter = createUsageCounter({
    isOn: async () => {
        await store.dispatch('user/ensureUser');
        return !!store.state.user.features?.count_use && !store.state.user.impersonatingUserId;
    },
    send: (body) => axios.post(`${urlBase.userApi}/usage-events`, body, axiosConfig({ userAuth: true })),
    memory: {
        getItem: (key) => window.sessionStorage.getItem(key),
        setItem: (key, value) => window.sessionStorage.setItem(key, value),
    },
});

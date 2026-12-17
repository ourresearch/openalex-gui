// LibKey "Read through your library" links (oxjob #3635): the pure half (no store, no DOM), so it unit-tests in Node.
//
// A reader picks their library once; journal articles then show a "Read through <library>" button that opens
// LibKey's link for that library: the PDF through the library's sign-in when it has access, else LibKey's access
// options (link resolver, interlibrary loan), or LibKey's retraction notice. Version 1 is link-only: the address is
// built here, so a page view never calls LibKey. users-api serves the Library List and the reader's saved library.

const LIBKEY_LINK_BASE = 'https://libkey.io/libraries';

// Work types LibKey knows: journal articles and their kin. Datasets, preprints and theses land on its "not found" page.
const JOURNAL_ARTICLE_TYPES = new Set(['article', 'review', 'letter', 'editorial', 'erratum', 'retraction']);

// Signed-out readers get the button once the agreement with Third Iron is signed and users-api's switch says
// 'everyone'. Until then the GUI doesn't ask users-api about them at all, so work pages cost users-api nothing; the
// launch flips this to true (oxjob #3635, PLAN Next Action 3) after measuring that traffic.
export const SIGNED_OUT_READERS = false;

// localStorage keys: the browser's library ({id, name}) and "my library isn't listed" (when it was clicked).
export const BROWSER_LIBRARY_KEY = 'libkeyLibrary';
const NOT_LISTED_KEY = 'libkeyNotListed';
// "My library isn't listed" hides the prompt this long, then it comes back: LibKey adds libraries, and a signed-out
// reader has no settings page to undo the click from.
const NOT_LISTED_DAYS = 30;

// "10.1021/x" from "https://doi.org/10.1021/x", "doi:10.1021/x" or "10.1021/x"; null when there is no DOI.
export function bareDoi(doi) {
    if (typeof doi !== 'string') return null;
    const bare = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
    return /^10\.\d{4,9}\/\S+$/.test(bare) ? bare : null;
}

// Each path segment percent-encoded, the slashes kept: old DOIs hold #, ?, ; and < (oxjob #3635 Test 7). A "." or
// ".." segment is encoded too, so no DOI can climb out of /libraries/{id}/.
export function encodeDoiPath(doi) {
    return doi.split('/')
        .map((part) => (part === '.' || part === '..' ? part.replace(/\./g, '%2E') : encodeURIComponent(part)))
        .join('/');
}

// LibKey's link for one paper at one library; null without a usable library id or DOI.
export function libkeyUrl(libraryId, doi) {
    const id = Number(libraryId);
    const bare = bareDoi(doi);
    if (!Number.isInteger(id) || id <= 0 || !bare) return null;
    return `${LIBKEY_LINK_BASE}/${id}/${encodeDoiPath(bare)}?utm_source=openalex`;
}

// Does this work get a library button? A journal article with a DOI, whose publisher copy is not already free.
export function isLibkeyWork(work) {
    if (!work || !bareDoi(work.doi)) return false;
    const primary = work.primary_location || {};
    if (primary.is_oa) return false;
    if (primary.source?.type !== 'journal') return false;
    return JOURNAL_ARTICLE_TYPES.has(work.type);
}

// Which library a reader's button uses: signed in, their account's (their own, else their organization's: users-api
// decides), else the browser's; signed out, the browser's.
export function chooseLibrary({ accountLibrary, browserLibrary }) {
    return validLibrary(accountLibrary) || validLibrary(browserLibrary) || null;
}

export function validLibrary(library) {
    if (!library || typeof library !== 'object') return null;
    const id = Number(library.id);
    if (!Number.isInteger(id) || id <= 0 || typeof library.name !== 'string' || !library.name.trim()) return null;
    return { id, name: library.name.trim() };
}

// Lower case, accents gone, punctuation to spaces: "Liege" finds "University of Liège" (LibKey asks for
// accent-blind search). Letters of every script stay, so "東京" finds 東京大学.
export function foldForSearch(text) {
    return String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Libraries whose name holds every word of the query (any order); names that start with it first.
export function matchLibraries(libraries, query, limit = 50) {
    const folded = foldForSearch(query);
    const words = folded.split(' ').filter(Boolean);
    if (!words.length) return libraries.slice(0, limit);
    const hits = [];
    for (const library of libraries) {
        const name = library._folded ?? foldForSearch(library.name);
        if (words.every((w) => name.includes(w))) {
            hits.push({ library, rank: name.startsWith(folded) ? 0 : 1 });
        }
    }
    hits.sort((a, b) => a.rank - b.rank);
    return hits.slice(0, limit).map((h) => h.library);
}

// The browser's own choice, kept in localStorage (signed-out readers, and signed-in ones with no account library).
export function readBrowserLibrary(storage) {
    try {
        return validLibrary(JSON.parse(storage?.getItem(BROWSER_LIBRARY_KEY) || 'null'));
    } catch {
        return null;
    }
}

// Storage can be missing or throw (private modes, blocked cookies, a full quota): then nothing is remembered, and
// nothing breaks.
export function browserStorage() {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
        return null;
    }
}

export function writeBrowserLibrary(storage, library) {
    try {
        const valid = validLibrary(library);
        if (valid) {
            storage?.setItem(BROWSER_LIBRARY_KEY, JSON.stringify(valid));
            storage?.removeItem(NOT_LISTED_KEY);
        } else {
            storage?.removeItem(BROWSER_LIBRARY_KEY);
        }
    } catch { /* not remembered */ }
}

export function readNotListed(storage, now = Date.now()) {
    try {
        const at = Number(storage?.getItem(NOT_LISTED_KEY));
        return at > 0 && now - at < NOT_LISTED_DAYS * 24 * 60 * 60 * 1000;
    } catch {
        return false;
    }
}

export function writeNotListed(storage, notListed, now = Date.now()) {
    try {
        if (notListed) storage?.setItem(NOT_LISTED_KEY, String(now));
        else storage?.removeItem(NOT_LISTED_KEY);
    } catch { /* not remembered */ }
}

// LibKey "Read through your library" links (oxjob #3635): the reader's library and the Library List.
//
// Signed in, users-api decides: /users/me carries features.libkey and libkey_library (the reader's own library, else
// their organization's). The browser's own choice (localStorage) is used signed out, and signed in when the account
// has none; GET /libkey says whether the button is on for a signed-out reader (asked only once SIGNED_OUT_READERS is
// on, at launch) and whether that library is still on LibKey's list. The list itself (GET /libkey/libraries) loads only when the picker opens.
import axios from 'axios';
import { urlBase, axiosConfig } from '@/apiConfig';
import { hasBrowser } from '@/utils/env';
import {
    browserStorage, chooseLibrary, foldForSearch, readBrowserLibrary, readNotListed, SIGNED_OUT_READERS, validLibrary,
    writeBrowserLibrary, writeNotListed,
} from '@/libkey';

// GET /libkey's answer for a signed-out reader, kept per tab for a few minutes so full page loads don't repeat it.
const STATUS_CACHE_KEY = 'libkeyStatus';
const STATUS_CACHE_MS = 5 * 60 * 1000;

function readStatusCache(libraryId) {
    try {
        const cached = JSON.parse(sessionStorage.getItem(STATUS_CACHE_KEY) || 'null');
        if (cached && Date.now() - cached.at < STATUS_CACHE_MS && cached.libraryId === (libraryId ?? null)) {
            return cached;
        }
    } catch { /* no cache */ }
    return null;
}

function writeStatusCache(libraryId, enabled, library) {
    try {
        sessionStorage.setItem(STATUS_CACHE_KEY, JSON.stringify(
            { at: Date.now(), libraryId: libraryId ?? null, enabled, library }));
    } catch { /* storage full or off: fine */ }
}

// Save the reader's own library on their account (null clears it), then reload /users/me, which carries the library
// their button now uses.
async function saveAccountLibrary(dispatch, userId, libraryId) {
    await axios.patch(`${urlBase.userApi}/users/${userId}`,
        { libkey_library_id: libraryId }, axiosConfig({ userAuth: true }));
    await dispatch('user/fetchUser', null, { root: true });
}

function forgetStatusCache() {
    try {
        sessionStorage.removeItem(STATUS_CACHE_KEY);
    } catch { /* nothing to forget */ }
}

let initInFlight = null;

const initialState = () => ({
    initialized: false,
    // Signed out: is the button on (GET /libkey)?
    anonEnabled: false,
    // The browser's library, once users-api confirmed it is still on the list.
    browserLibrary: null,
    notListed: false,
    libraries: null,
    librariesLoading: false,
    librariesError: null,
});

export default {
    namespaced: true,
    state: initialState,
    getters: {
        signedIn: (state, getters, rootState) => !!rootState.user.id,
        enabled: (state, getters, rootState) =>
            getters.signedIn ? !!rootState.user.features?.libkey : state.anonEnabled,
        library: (state, getters, rootState) => {
            if (!getters.enabled) return null;
            return chooseLibrary({
                accountLibrary: getters.signedIn ? rootState.user.libkeyLibrary : null,
                browserLibrary: state.browserLibrary,
            });
        },
    },
    mutations: {
        setStatus(state, { anonEnabled, browserLibrary }) {
            state.anonEnabled = !!anonEnabled;
            state.browserLibrary = validLibrary(browserLibrary);
            state.initialized = true;
        },
        setBrowserLibrary(state, library) {
            state.browserLibrary = validLibrary(library);
        },
        setNotListed(state, value) {
            state.notListed = !!value;
        },
        setLibraries(state, libraries) {
            state.libraries = libraries;
        },
        setLibrariesLoading(state, { loading, error = null }) {
            state.librariesLoading = loading;
            state.librariesError = error;
        },
        // On sign-in and sign-out: the next init starts over (the list differs too: library 1390 is for flagged
        // accounts only).
        reset(state) {
            Object.assign(state, initialState());
            forgetStatusCache();
        },
    },
    actions: {
        // Once per page load, in the browser only. Asks users-api only when there is something to ask: a signed-out
        // reader (is it on?), or a browser library to check.
        init({ state, dispatch }) {
            if (!hasBrowser || state.initialized) return Promise.resolve();
            if (!initInFlight) {
                // Wait for /users/me, so a signed-in reader is never asked about as a signed-out one.
                initInFlight = dispatch('user/ensureUser', null, { root: true })
                    .then(() => dispatch('checkStatus'))
                    .finally(() => { initInFlight = null; });
            }
            return initInFlight;
        },

        checkStatus({ commit, getters, rootState }) {
            const signedIn = getters.signedIn;
            const off = () => {
                commit('setStatus', { anonEnabled: false, browserLibrary: null });
                return Promise.resolve();
            };
            // Readers who can't get the button cost nothing: no storage read, no request.
            if (signedIn ? !rootState.user.features?.libkey : !SIGNED_OUT_READERS) return off();
            const storage = browserStorage();
            commit('setNotListed', readNotListed(storage));
            const saved = readBrowserLibrary(storage);
            // Signed in, users-api already answered in /users/me; ask only to check this browser's library, which is
            // used when the account has none.
            if (signedIn && (rootState.user.libkeyLibrary || !saved)) return off();
            const cached = !signedIn && readStatusCache(saved?.id);
            if (cached) {
                commit('setStatus', { anonEnabled: cached.enabled, browserLibrary: cached.library });
                return Promise.resolve();
            }
            const params = saved ? `?library=${encodeURIComponent(saved.id)}` : '';
            return axios.get(`${urlBase.userApi}/libkey${params}`, axiosConfig({ userAuth: true }))
                .then((resp) => {
                    const { enabled, library } = resp.data || {};
                    commit('setStatus', { anonEnabled: enabled, browserLibrary: library });
                    if (!signedIn) writeStatusCache(saved?.id, !!enabled, library || null);
                })
                .catch(() => {
                    // 404 (switched off) or a network error: no button.
                    commit('setStatus', { anonEnabled: false, browserLibrary: null });
                    if (!signedIn) writeStatusCache(saved?.id, false, null);
                });
        },

        async loadLibraries({ state, commit }) {
            if (state.libraries || state.librariesLoading) return;
            commit('setLibrariesLoading', { loading: true });
            try {
                const resp = await axios.get(`${urlBase.userApi}/libkey/libraries`, axiosConfig({ userAuth: true }));
                const libraries = (resp.data?.results || []).map((l) => ({ ...l, _folded: foldForSearch(l.name) }));
                commit('setLibraries', libraries);
                commit('setLibrariesLoading', { loading: false });
            } catch (e) {
                commit('setLibrariesLoading', {
                    loading: false,
                    error: e?.response?.status === 503
                        ? "LibKey's library list isn't available right now. Please try again later."
                        : "Sorry, we couldn't load the library list.",
                });
            }
        },

        // Signed in: saved on the account. Signed out: kept in this browser.
        async chooseLibrary({ commit, getters, dispatch, rootState }, library) {
            const valid = validLibrary(library);
            if (!valid) return;
            if (getters.signedIn) {
                await saveAccountLibrary(dispatch, rootState.user.id, valid.id);
            } else {
                writeBrowserLibrary(browserStorage(), valid);
                writeStatusCache(valid.id, true, valid);
                commit('setBrowserLibrary', valid);
            }
            writeNotListed(browserStorage(), false);
            commit('setNotListed', false);
        },

        async clearLibrary({ commit, getters, dispatch, rootState }) {
            if (getters.signedIn && rootState.user.libkeyOwnLibraryId) {
                await saveAccountLibrary(dispatch, rootState.user.id, null);
            }
            writeBrowserLibrary(browserStorage(), null);
            commit('setBrowserLibrary', null);
        },

        markNotListed({ commit }) {
            writeNotListed(browserStorage(), true);
            commit('setNotListed', true);
        },
    },
};

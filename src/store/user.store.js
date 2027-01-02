import axios from "axios";
import {url} from "@/url";
import {api} from "@/api";
import {navigation} from '@/navigation';
import {urlBase, axiosConfig} from "@/apiConfig.js"
import {isPastQuestion, markPastQuestion} from "@/institutionQuestion"
import {sanitizeRedirectPath} from "@/util";
import {bootUser, readUserCache, writeUserCache, clearUserCache, apiKeyFromToken} from "@/store/userBoot";
import {searchQueryKey, savedSearchQueryKey} from "@/savedSearchIdentity";
import {orcidAutoClaim} from "@/components/Entity/claimCopy.js";
import {signupKeys} from "@/components/Orcid/orcidAuth.js";
import {magicLoginConfig} from "@/store/magicLoginConfig.js";
import {normalizeFunderIds} from "@/grantCuration/ids";

import shortUuid from 'short-uuid';

const apiBaseUrl = urlBase.userApi

// Newest in-flight GET /saved-search, or null (oxjob #860; see ensureSavedSearches).
let savedSearchesInFlight = null
// Newest in-flight fetchUser, or null (see ensureUser).
let userInFlight = null

// Who is signed in, and with which key: the signed-out values. The initial state and logout both start from here
// (oxjob #1999), so logout can't miss a field: it used to keep apiKey, so a logged-out tab kept spending the
// person's key, and isAdmin.
export function signedOutUser() {
    return {
        id: "",
        name: "",
        email: "",
        authorId: "",
        isAdmin: false,
        isLibrarian: false,
        isSiteCurator: false,
        apiKey: null,
        retiredApiKey: null,
        // The key an AI agent asked for on this account, if any (oxjob #1697): its ending and status only.
        agentApiKey: null,
        plan: null,
        planExpiresAt: null,
        organizationId: null,
        organizationName: null,
        organizationRole: null,
        organizationPlan: null,
        // The F-ids an organization curates as a funder (oxjob #3033); [] for every other org.
        organizationFunderIds: [],
        // Features users-api switches on per account (oxjob #3033): {grant_curation: bool} during the dark launch.
        features: {},
        // LibKey (oxjob #3635): the library this reader's button uses ({id, name, source}: their own, else their
        // organization's), and the id they chose themselves.
        libkeyLibrary: null,
        libkeyOwnLibraryId: null,
        activeBoost: null,
        rateThrottled: false,
        orgRateThrottled: false,
        emails: [],
        claim: null,
        claimEligibility: null,  // 'instant' | 'review' (users-api /users/me)
        claimCheckEmail: null,   // a university address to check against the profile, when not instant (#3382)
        verifiedOrcid: null,     // ORCID iD proven by ORCID sign-in (#1466)
        canLogInWithOrcid: false, // this account can log in with that iD (#2538)
        institutionNeeded: false, // a new account that hasn't said which institution it's with (#4031)
        savedSearches: [],
        // True once /saved-search has returned at least once this session
        // (oxjob #860: the list loads in the background after /users/me, so an
        // empty list is not "no saved searches" until this is set).
        savedSearchesLoaded: false,
        // True once the LIVE /users/me has been applied this session (as
        // opposed to the localStorage copy restored at boot). Role-gated
        // routes wait for this; see router.beforeEach.
        userLive: false,
        userFromCache: false,
    }
}

// users-api's limit on a saved search's name and description (views.py character_limit).
export const SAVED_SEARCH_NAME_MAX = 400

export function capSavedSearchName(name) {
    if (typeof name !== "string" || name.length <= SAVED_SEARCH_NAME_MAX) return name
    return Array.from(name).slice(0, SAVED_SEARCH_NAME_MAX - 1).join("").trimEnd() + "…"
}

export default {
    namespaced: true,
    // #1689: a function, so each store instance (one per SSR request) gets its own state.
    state: () => ({
        ...signedOutUser(),
        columnViews: [],
        facetViews: [],
        isSaving: false,
        renameId: null,
        editAlertId: null,
        activeSearchId: null,
        // The query of the results page that id was read from (searchQueryKey): "saved"
        // means it is the stored query, not just the id (oxjob #2002).
        activeSearchKey: null,
        impersonatingUserId: null,
        impersonatingUserName: null,
    }),
    mutations: {
        setToken(state, token) {
            // A new token means a (possibly different) account: never let the
            // previous account's cached /me boot under it.
            clearUserCache(localStorage)
            localStorage.setItem("token", token);
        },
        setRenameId(state, id) {
            state.renameId = id
        },
        setEditAlertId(state, id) {
            state.editAlertId = id
        },
        // The SERP's ?id= and the page it sits on (oxjob #2002); {} clears it.
        setActiveSearch(state, {id, path, query} = {}) {
            state.activeSearchId = id ?? null
            state.activeSearchKey = id ? searchQueryKey(path, query) : null
        },
        setImpersonation(state, { userId, userName }) {
            state.impersonatingUserId = userId;
            state.impersonatingUserName = userName;
            if (userId) {
                localStorage.setItem('impersonatingUserId', userId);
                localStorage.setItem('impersonatingUserName', userName || '');
            } else {
                localStorage.removeItem('impersonatingUserId');
                localStorage.removeItem('impersonatingUserName');
            }
        },
        restoreImpersonation(state) {
            state.impersonatingUserId = localStorage.getItem('impersonatingUserId') || null;
            state.impersonatingUserName = localStorage.getItem('impersonatingUserName') || null;
        },
        setAuthorIdDirect(state, authorId) {
            state.authorId = authorId;
        },
        setName(state, name) {
            state.name = name;
        },
        logout(state) {
            Object.assign(state, signedOutUser())
            localStorage.removeItem("token")
            clearUserCache(localStorage)
            navigation.push("/")
        },
        setFromApiResp(state, apiResp) {
            state.id = apiResp.id
            state.name = apiResp.display_name
            state.email = apiResp.email
            state.isAdmin = apiResp.is_admin
            state.isLibrarian = apiResp.is_librarian
            state.isSiteCurator = apiResp.is_site_curator
            state.authorId = apiResp.author_id
            state.apiKey = apiResp.api_key || null
            state.retiredApiKey = apiResp.retired_api_key || null
            state.agentApiKey = apiResp.agent_api_key || null
            state.plan = apiResp.plan || null
            state.planExpiresAt = apiResp.plan_expires_at || null
            state.organizationId = apiResp.organization_id || null
            state.organizationName = apiResp.organization_name || null
            state.organizationRole = apiResp.organization_role || null
            state.organizationPlan = apiResp.organization_plan || null
            // oxjob #3033: /users/me carries the org's funder ids as organization.funder_ids (or the flat
            // organization_funder_ids), and the per-account features that gate grant curation.
            state.organizationFunderIds = normalizeFunderIds(
                apiResp.organization?.funder_ids ?? apiResp.organization_funder_ids)
            state.features = apiResp.features && typeof apiResp.features === 'object' ? apiResp.features : {}
            state.libkeyLibrary = apiResp.libkey_library || null
            state.libkeyOwnLibraryId = apiResp.libkey_library_id || null
            state.activeBoost = apiResp.active_boost || null
            state.rateThrottled = !!apiResp.rate_throttled
            state.orgRateThrottled = !!apiResp.org_rate_throttled
            state.emails = apiResp.emails || []
            state.claim = apiResp.claim || null
            state.claimEligibility = apiResp.claim_eligibility || null
            state.claimCheckEmail = apiResp.claim_check_email || null
            state.verifiedOrcid = apiResp.verified_orcid || null
            state.canLogInWithOrcid = !!apiResp.can_log_in_with_orcid
            state.institutionNeeded = !!apiResp.institution_needed && !isPastQuestion(apiResp.id)
        },
        // Answered, or let through because we couldn't ask or save (oxjob #4031).
        passInstitutionQuestion(state) {
            state.institutionNeeded = false
            markPastQuestion(state.id)
        },
        setEmails(state, emails) {
            state.emails = emails || []
        },
        setAgentApiKey(state, summary) {
            state.agentApiKey = summary || null
        },
    },
    actions: {

        // **************************************************
        // USER PROPER
        // **************************************************

        // read
        // oxjob #860: the router guard awaits this before resolving the FIRST
        // route, and App.vue paints no chrome until then. So only /users/me is
        // awaited here (the guards need userId/isAdmin/organizationRole); the
        // saved-search list and rate-limit data load in the
        // background. Anything that needs the saved-search list to be complete
        // awaits `ensureSavedSearches` (the SERP's ?id= restore does).
        // Returns `{me, settled}` — `settled` resolves once the background
        // loads have all finished, for callers that want to wait.
        async fetchUser({commit, dispatch, state}) {
            // Restore impersonation from localStorage on page refresh
            commit('restoreImpersonation');

            const p = bootUser({
                fetchMe: async () => {
                    const resp = await axios.get(
                        apiBaseUrl + "/users/me",
                        axiosConfig({userAuth: true})
                    )
                    return resp.data
                },
                applyMe: (data) => {
                    commit("setFromApiResp", data)
                    commit("setFeatureFlags", data.feature_flags || [], { root: true })
                    state.userLive = true
                    state.userFromCache = false
                    // Stale-while-revalidate copy for the next boot. Not while
                    // impersonating: that body is the target user's, not ours.
                    if (!state.impersonatingUserId) {
                        writeUserCache(localStorage, localStorage.getItem("token"), data)
                    }
                },
                background: [
                    () => dispatch("fetchSavedSearches"),
                    () => dispatch("fetchRateLimitData", null, { root: true }),
                ],
            })
            userInFlight = p
            p.catch(() => {}).then(() => {
                if (userInFlight === p) userInFlight = null
            })
            return p
        },

        // Resolve once any in-flight fetchUser has settled (never rejects).
        // For code that must know whether a token-holder is really logged in
        // before acting (the SERP's ?id= restore) now that public routes no
        // longer wait for /users/me.
        ensureUser() {
            return userInFlight ? userInFlight.catch(() => {}) : Promise.resolve()
        },

        // Boot from the localStorage copy of the last /users/me (same token
        // only). Returns true if a user was restored. The live /me still runs
        // right after and overwrites everything here.
        restoreUserFromCache({commit, state}) {
            if (state.id) return true
            if (localStorage.getItem('impersonatingUserId')) return false
            const token = localStorage.getItem("token")
            const me = readUserCache(localStorage, token)
            if (!me) return false
            // The cache strips the key, but the token it is bound to IS the key (#290). Without it a signed-in
            // person's first API calls went out keyless and hit the anonymous limit (oxjob #1744, #1999).
            commit("setFromApiResp", {...me, api_key: apiKeyFromToken(token)})
            commit("setFeatureFlags", me.feature_flags || [], { root: true })
            state.userFromCache = true
            return true
        },
        
        // The institution question (oxjob #4031): {needed, answer, suggestion}. Time limits, because a new account
        // waits on these: a stalled call must fail, so the page can let them through.
        async fetchInstitutionAnswer({commit}) {
            const {data} = await axios.get(apiBaseUrl + "/users/me/institution",
                {...axiosConfig({userAuth: true}), timeout: 8000})
            if (!data.needed) commit("passInstitutionQuestion")
            return data
        },
        async saveInstitutionAnswer({commit, dispatch}, body) {
            const {data} = await axios.put(apiBaseUrl + "/users/me/institution", body,
                {...axiosConfig({userAuth: true}), timeout: 12000})
            commit("passInstitutionQuestion")
            // Refreshes the /users/me copy the next page load boots from.
            dispatch("fetchUser").catch(() => {})
            return data
        },

        async startImpersonation({ commit, dispatch }, { userId, userName }) {
            commit('setImpersonation', { userId, userName });
            await dispatch('fetchUser');
        },
        
        async stopImpersonation({ commit, dispatch }) {
            commit('setImpersonation', { userId: null, userName: null });
            await dispatch('fetchUser');
        },

        // Payload: the token, or {token, turnstileToken}. Activating a key an AI agent asked for needs the
        // Turnstile token (oxjob #1697); users-api ignores it for every other login.
        async loginWithMagicToken({commit, dispatch}, payload) {
            const {token: magicToken, turnstileToken} = typeof payload === "string" ? {token: payload} : payload
            const body = turnstileToken ? {token: magicToken, turnstile_token: turnstileToken} : {token: magicToken}
            // A sign-up with ORCID links the iD only in the browser that signed in to ORCID: send its key (#2538).
            const orcidKeys = signupKeys()
            if (orcidKeys.length) body.orcid_browser_keys = orcidKeys
            const resp = await axios.post(apiBaseUrl + "/users/magic-login", body, magicLoginConfig())
            // oxjob #290: store the api_key as the universal auth credential
            // (was the JWT access_token). users-api accepts api_key on the same
            // Bearer header, and unlike the JWT it survives the Cloudflare proxy
            // (fixes the #266 collection-filter footgun). Fall back to the JWT
            // only if api_key is somehow absent.
            commit("setToken", resp.data.api_key || resp.data.access_token)
            // The login itself succeeded here; the page decides "you're in" from that alone (oxjob #1999). A failed
            // profile load is not a failed login: the app loads the profile again on the next page.
            try {
                await dispatch("fetchUser")
            } catch (e) {
                console.error("Logged in, but loading the profile failed:", e)
            }
            // Return the response body so callers can tailor copy — e.g. an org
            // invite acceptance carries created_account / organization_name (#317).
            return resp.data
        },

        // Password login: ONLY the OpenAI plugin reviewer account can use it
        // (oxjob #1294; /login/reviewer). Everyone else uses the magic link.
        async loginWithPassword({commit, dispatch}, {email, password}) {
            const resp = await axios.post(apiBaseUrl + "/users/login", {email, password})
            commit("setToken", resp.data.api_key)
            await dispatch("fetchUser")
        },

        async requestSignupEmail(_, signupObj) {
            const body = {
                email: signupObj.email,
                display_name: signupObj.displayName,
            }
            // Where to send them after they click the emailed link (oxjob #855).
            // Sanitized here as well as server-side: cheap, and it keeps a
            // hostile value from leaving the browser at all. users-api drops
            // anything it doesn't like without failing the signup, so an older
            // backend simply ignores this field.
            const redirect = sanitizeRedirectPath(signupObj.redirect, null)
            if (redirect) {
                body.redirect = redirect
            }
            // Cloudflare Turnstile token (oxjob #252 Phase 4). Backend
            // rejects 403 turnstile_required if missing on prod; in local
            // dev the backend skips the check when TURNSTILE_SECRET is unset.
            if (signupObj.turnstileToken) {
                body.turnstile_token = signupObj.turnstileToken
            }
            // Sign-up with ORCID (#2538): the emailed link also links this iD, when opened in this browser.
            if (signupObj.orcidToken) {
                body.orcid_token = signupObj.orcidToken
                body.orcid_browser_key_hash = signupObj.orcidBrowserKeyHash
            }
            // Add localhost port for local development
            if (window.location.hostname === 'localhost') {
                body.localhost = window.location.port || '8080'
            }
            const resp = await axios.post(
                apiBaseUrl + "/users/magic-login-request",
                body,
            )
            return resp
        },
        // `payload` is either a bare email string (the long-standing shape) or
        // {email, redirect} since oxjob #855. Accepting both keeps any caller
        // that hasn't been updated working unchanged.
        async requestLoginEmail(_, payload) {
            const {email, redirect: rawRedirect} = (typeof payload === 'string')
                ? {email: payload}
                : (payload || {})
            const body = { email }
            const redirect = sanitizeRedirectPath(rawRedirect, null)
            if (redirect) {
                body.redirect = redirect
            }
            // Add localhost port for local development
            if (window.location.hostname === 'localhost') {
                body.localhost = window.location.port || '8080'
            }
            const resp = await axios.post(
                apiBaseUrl + "/users/magic-login-request",
                body
            )
            return resp
        },

        // **************************************************
        // EMAILS
        // **************************************************

        async fetchEmails({commit}) {
            const resp = await axios.get(
                apiBaseUrl + "/users/me/emails",
                axiosConfig({userAuth: true})
            )
            commit("setEmails", resp.data.emails || [])
            return resp.data.emails || []
        },

        async addEmail({dispatch}, email) {
            const body = {email}
            if (window.location.hostname === 'localhost') {
                body.localhost = window.location.port || '8080'
            }
            await axios.post(
                apiBaseUrl + "/users/me/emails",
                body,
                axiosConfig({userAuth: true})
            )
            await dispatch("fetchEmails")
        },

        async removeEmail({dispatch}, emailId) {
            await axios.delete(
                apiBaseUrl + `/users/me/emails/${emailId}`,
                axiosConfig({userAuth: true})
            )
            // server may have auto-promoted a new primary — refresh whole user
            await dispatch("fetchUser")
        },

        async makePrimary({dispatch}, emailId) {
            await axios.post(
                apiBaseUrl + `/users/me/emails/${emailId}/make-primary`,
                {},
                axiosConfig({userAuth: true})
            )
            await dispatch("fetchUser")
        },

        async resendVerification({dispatch}, emailId) {
            const body = {}
            if (window.location.hostname === 'localhost') {
                body.localhost = window.location.port || '8080'
            }
            await axios.post(
                apiBaseUrl + `/users/me/emails/${emailId}/resend-verification`,
                body,
                axiosConfig({userAuth: true})
            )
            await dispatch("fetchEmails")
        },

        // Admin: manage another user's emails. Caller re-fetches the target user.
        async adminAddEmail(_ctx, {userId, email}) {
            const body = {email}
            if (window.location.hostname === 'localhost') {
                body.localhost = window.location.port || '8080'
            }
            await axios.post(
                apiBaseUrl + `/users/${userId}/emails`,
                body,
                axiosConfig({userAuth: true})
            )
        },

        async adminRemoveEmail(_ctx, {userId, emailId}) {
            await axios.delete(
                apiBaseUrl + `/users/${userId}/emails/${emailId}`,
                axiosConfig({userAuth: true})
            )
        },

        async adminMakePrimary(_ctx, {userId, emailId}) {
            await axios.post(
                apiBaseUrl + `/users/${userId}/emails/${emailId}/make-primary`,
                {},
                axiosConfig({userAuth: true})
            )
        },

        async adminResendVerification(_ctx, {userId, emailId}) {
            const body = {}
            if (window.location.hostname === 'localhost') {
                body.localhost = window.location.port || '8080'
            }
            await axios.post(
                apiBaseUrl + `/users/${userId}/emails/${emailId}/resend-verification`,
                body,
                axiosConfig({userAuth: true})
            )
        },

        async verifyEmail({dispatch}, token) {
            const resp = await axios.post(
                apiBaseUrl + "/users/verify-email",
                {token}
            )
            // verify is anonymous; refresh only if signed in
            if (localStorage.getItem("token")) {
                await dispatch("fetchUser")
            }
            return resp.data
        },

        // **************************************************
        // CLAIM PROFILE
        // **************************************************

        async setAuthorId({dispatch, getters}, payload) {
            // Accepts either a string authorId (legacy) or {authorId, evidence}.
            // The backend requires non-empty `evidence` (max 2000 chars after bleach).
            const authorId = typeof payload === 'string' ? payload : payload.authorId
            const evidence = typeof payload === 'string' ? '' : (payload.evidence || '')
            const myUrl = apiBaseUrl + `/users/${getters.userId}/author/${authorId}`
            const resp = await axios.post(
                myUrl,
                { evidence },
                axiosConfig({userAuth: true})
            )
            await dispatch("fetchUser")
            return resp.data  // {auto_approved, claim_id, decision, message}
        },

        // The verifier answers a claim within about a minute (#1466). Poll
        // /users/me until the claim leaves 'pending', or give up after timeoutMs.
        async pollClaim({dispatch, state}, {timeoutMs = 120000, everyMs = 3000} = {}) {
            const until = Date.now() + timeoutMs
            while (Date.now() < until) {
                await new Promise((res) => setTimeout(res, everyMs))
                await dispatch("fetchUser")
                if (!state.claim || state.claim.decision !== 'pending') break
            }
            return state.claim
        },

        // ORCID sign-in (#1466): exchange the code from orcid.org for a verified iD.
        async linkOrcid({dispatch}, {code, redirectUri}) {
            const resp = await axios.post(
                apiBaseUrl + "/users/me/orcid",
                {code, redirect_uri: redirectUri},
                axiosConfig({userAuth: true})
            )
            await dispatch("fetchUser")
            return resp.data
        },

        // After linking from Settings (#1475): claim the profile that carries
        // the linked iD (rules: orcidAutoClaim). The verifier approves it by
        // `orcid_login` in about a minute. Returns the author id claimed, or null.
        async claimOrcidProfile({state, dispatch}) {
            if (!state.verifiedOrcid || state.authorId) return null
            const resp = await axios.get(urlBase.api + "/authors", {params: {
                filter: `orcid:${state.verifiedOrcid},works_count:>0`,
                sort: "works_count:desc",
                select: "id",
                "per-page": 1,
            }})
            const authorId = orcidAutoClaim({
                authorId: state.authorId,
                claim: state.claim,
                profileIds: (resp.data?.results || []).map((a) => a.id),
            })
            if (!authorId) return null
            await dispatch("setAuthorId", {authorId, evidence: ""})
            return {authorId}
        },

        // Log in with ORCID (#2538). Signed in: {api_key, user}. No account uses the iD: {no_account, orcid,
        // name, email, orcid_token}; the sign-up form sends the token with an email (requestSignupEmail).
        async loginWithOrcid({commit, dispatch}, {code, redirectUri}) {
            const resp = await axios.post(
                apiBaseUrl + "/users/orcid-login",
                {code, redirect_uri: redirectUri},
            )
            if (!resp.data.api_key) return resp.data
            commit("setToken", resp.data.api_key)
            try {
                await dispatch("fetchUser")
            } catch (e) {
                console.error("Logged in, but loading the profile failed:", e)
            }
            return resp.data
        },

        async unlinkOrcid({dispatch}) {
            await axios.delete(apiBaseUrl + "/users/me/orcid", axiosConfig({userAuth: true}))
            await dispatch("fetchUser")
        },

        async deleteAuthorId({commit, dispatch, state, getters}) {
            // Short id: a full-URL author id would put "https://" inside the path.
            const authorId = (state.authorId || "").split("/").pop().toUpperCase()
            await axios.delete(
                apiBaseUrl + `/users/${getters.userId}/author/${authorId}`,
                axiosConfig({userAuth: true})
            )
            await dispatch("fetchUser")
            commit("snackbar", "Profile unclaimed", {root: true})
        },

        // Submit one or more author curations (POST /curations). `curations`
        // is an array of {entity, entity_id, property, action, value}, or a
        // single such object. The backend authorizes claim-owners for their
        // own claimed author only. oxjob #187.
        //
        // Returns `{ rows, skipped, errors }`:
        //   - rows: the committed Curation objects (created or dedup-matched)
        //   - skipped: per-item no-ops ({index, reason}) — desired state
        //              already held in live OpenAlex data, nothing committed
        //   - errors: per-item failures ({index, status, error}) — usually
        //             validation/auth/503 verification timeouts
        //
        // Wire shapes (oxjob #291):
        //   - Single-object POST: 201 bare curation OR 200 {skipped, reason}.
        //   - Array POST: 207 Multi-Status with {summary, results: [{index,
        //     status, curation, skipped, reason, error}, ...]}.
        // We collapse both into the same `{rows, skipped, errors}` so callers
        // don't have to know the wire shape.
        async submitAuthorCurations(_ctx, curations) {
            try {
                const resp = await axios.post(
                    apiBaseUrl + `/curations`,
                    curations,
                    axiosConfig({userAuth: true})
                )
                const rows = []
                const skipped = []
                const errors = []
                if (Array.isArray(curations)) {
                    const items = resp.data?.results || []
                    items.forEach((it) => {
                        if (it.curation) rows.push(it.curation)
                        if (it.skipped) skipped.push({index: it.index, reason: it.reason})
                        // per-item 503/422/400 → surface as error; don't throw
                        if (it.status >= 400) errors.push({index: it.index, status: it.status, error: it.error})
                    })
                } else if (resp.data?.skipped) {
                    skipped.push({index: 0, reason: resp.data.reason})
                } else if (resp.data) {
                    rows.push(resp.data)
                }
                return {rows, skipped, errors}
            } catch (e) {
                if (e?.response?.status === 429) {
                    // users-api says which limit (works added, or an organization's edits to its people's profiles, #2114)
                    throw new Error(e?.response?.data?.message || "You've reached today's limit of edits. Please try again tomorrow.")
                }
                // 503 here is a request-level fail-closed (the no-op verifier
                // can no longer be reached at all). Per-item 503s in a 207
                // come back in `errors`, not as a throw. oxjob #199 / #291.
                if (e?.response?.status === 503) {
                    throw new Error(e?.response?.data?.message || "Couldn't verify your change right now. Please try again in a moment.")
                }
                throw new Error(e?.response?.data?.message || "Couldn't submit your change. Please try again.")
            }
        },

        // Fetch the logged-in user's own works curations for one claimed
        // author (GET /curations; a regular user only ever sees their own).
        // `value` on both works/replace (add) and works/remove is the author
        // OpenAlex id, so filtering by it returns exactly this author's
        // add/remove rows. Pages through all results. oxjob #187.
        async fetchAuthorCurations(_ctx, authorId) {
            const perPage = 100
            let page = 1
            const all = []
            try {
                // eslint-disable-next-line no-constant-condition
                while (true) {
                    const resp = await axios.get(
                        apiBaseUrl + `/curations`,
                        {
                            ...axiosConfig({userAuth: true}),
                            params: {value: authorId, per_page: perPage, page},
                        }
                    )
                    const results = resp.data?.results || []
                    all.push(...results)
                    const totalPages = resp.data?.meta?.total_pages || 1
                    if (page >= totalPages || results.length === 0) break
                    page += 1
                }
                return all.filter(c => c.entity === 'works')
            } catch (e) {
                // Reconciliation is best-effort; never block the page on it.
                console.warn('fetchAuthorCurations failed', e)
                return []
            }
        },

        // The newest 100 curations of one property of an author profile (oxjob #4071). Whose, users-api decides: the
        // person's own; for an organization's owners and curators, their organization's; for site curators, everyone's.
        async fetchProfileCurations(_ctx, {authorId, property}) {
            try {
                const resp = await axios.get(
                    apiBaseUrl + `/curations`,
                    {
                        ...axiosConfig({userAuth: true}),
                        params: {entity: 'authors', q: authorId, per_page: 100},
                    }
                )
                return (resp.data?.results || []).filter(c => c.entity === 'authors' && c.property === property)
            } catch (e) {
                // Showing what's pending is best-effort, as in fetchAuthorCurations.
                console.warn('fetchProfileCurations failed', e)
                return null
            }
        },

        // The signed-in person's own curations on works (newest first, up to 1,000), for the funder edits on
        // Settings → Grant reporting (oxjob #2653). user_id keeps a staff or org list to the person's own rows.
        async fetchMyWorkCurations({state}) {
            const perPage = 100
            const all = []
            for (let page = 1; page <= 10; page += 1) {
                const resp = await axios.get(
                    apiBaseUrl + `/curations`,
                    {
                        ...axiosConfig({userAuth: true}),
                        params: {entity: 'works', user_id: state.id, per_page: perPage, page},
                    }
                )
                const results = resp.data?.results || []
                all.push(...results)
                const totalPages = resp.data?.meta?.total_pages || 1
                if (page >= totalPages || results.length < perPage) break
            }
            return all
        },

        // Cancel a pending curation (DELETE /curations/<id>; the owner may
        // delete their own). Used by the per-badge undo. oxjob #187.
        async deleteAuthorCuration(_ctx, curationId) {
            await axios.delete(
                apiBaseUrl + `/curations/${curationId}`,
                axiosConfig({userAuth: true})
            )
        },

        async updateName({commit, dispatch, state}, name) {
            const myUrl = apiBaseUrl + `/users/${state.id}`
            await axios.patch(
                myUrl,
                { display_name: name },
                axiosConfig({userAuth: true})
            )
            // Only the name changed. setFromApiResp reads users-api's snake_case fields, so feeding it this camelCase
            // state wiped the key, admin flag, author id and org until reload (oxjob #1999).
            commit("setName", name)
            commit("snackbar", "Name updated", {root: true})
        },

        async rotateApiKey({commit, state}, grace) {
            const myUrl = apiBaseUrl + `/users/${state.id}/api-key/rotate`
            const resp = await axios.post(
                myUrl,
                // oxjob #830: grace keeps the old key serving API requests
                // until it expires (it stops authenticating GUI sessions
                // immediately either way).
                { grace: grace || 'now' },
                axiosConfig({userAuth: true})
            )
            commit("setFromApiResp", resp.data)
            // oxjob #290: the api_key IS the session credential now, so rotating
            // it must update the stored token — otherwise the GUI keeps sending
            // the old (now-invalid) key and every request 401s.
            if (resp.data.api_key) {
                commit("setToken", resp.data.api_key)
            }
            return resp.data.api_key
        },

        async expireRetiredApiKey({commit, state}) {
            const myUrl = apiBaseUrl + `/users/${state.id}/api-key/retired`
            const resp = await axios.delete(myUrl, axiosConfig({userAuth: true}))
            commit("setFromApiResp", resp.data)
        },

        // Revoke the key an AI agent asked for (oxjob #1697). The account's own key is untouched.
        async revokeAgentApiKey({commit, state}) {
            const resp = await axios.delete(apiBaseUrl + `/users/${state.id}/api-key/agent`, axiosConfig({userAuth: true}))
            commit("setAgentApiKey", resp.data)
        },

        // **************************************************
        // SAVED SEARCHES
        // **************************************************


        // create
        async createSearch({commit, dispatch}, {search_url, name, description, has_alert}) {
            const id = shortUuid.generate()
            // The toolbar names a search after its query text, and users-api refuses a name over
            // 400 characters: a long Boolean search failed to save with no message (ZD 26666, oxjob #1091).
            name = capSavedSearchName(name)

            // add id to search_url
            const searchUrlObj = new URL(search_url)
            searchUrlObj.searchParams.set("id", id)
            searchUrlObj.searchParams.delete("preview")  // a saved search outlives the preview (oxjob #1437)
            search_url = searchUrlObj.toString()

            const put = (withAlert) => axios.put(
                apiBaseUrl + "/saved-search/" + id,
                {
                    search_url,
                    name,
                    description,
                    has_alert: withAlert
                },
                axiosConfig({userAuth: true}),
            )
            let resp
            try {
                try {
                    resp = await put(has_alert ?? false)
                } catch (e) {
                    // The API refuses alerts it can't run, with the reason, e.g. a works
                    // collection never gains new works (oxjob #1505). Save the search
                    // without the alert and say why.
                    if (!(has_alert && e?.response?.status === 400 && e.response.data?.message)) throw e
                    resp = await put(false)
                    commit("snackbar", {msg: e.response.data.message, color: "error"}, {root: true})
                }
            } catch (e) {
                // A save the API refuses says why instead of failing silently (oxjob #1091).
                const reason = e?.response?.data?.message
                commit("snackbar", {msg: "Couldn't save this search" + (reason ? `: ${reason}` : "."), color: "error"}, {root: true})
                throw e
            }
            await dispatch("fetchSavedSearches") // have to update the list
            await url.pushSearchUrlToRoute(navigation, search_url);
            return resp;
        },
        // create
        async createSearchFromTemplate({commit, dispatch, state, rootState}, id) {
            rootState.isLoading = true
            const searchToCopy = {
                ...state.savedSearches.find(s => s.id === id),
            }
            searchToCopy.name = "Copy of " + searchToCopy.name
            await dispatch("createSearch", searchToCopy)
            commit("snackbar", "Search copied", {root: true})
            rootState.isLoading = false
        },


        // read
        fetchSavedSearches({state}) {
            const p = (async () => {
                const resp = await axios.get(
                    apiBaseUrl + "/saved-search",
                    axiosConfig({userAuth: true})
                )
                const sorted = [
                    ...resp.data
                ].sort((a, b) => {
                    return a.updated > b.updated ? -1 : 1
                })

                state.savedSearches = sorted;
                state.savedSearchesLoaded = true;
            })()
            // Track the newest in-flight fetch so ensureSavedSearches can join
            // it (oxjob #860). Not deduped on purpose: the post-write callers
            // ("have to update the list") must always hit the server again.
            savedSearchesInFlight = p
            p.catch(() => {}).then(() => {
                if (savedSearchesInFlight === p) savedSearchesInFlight = null
            })
            return p
        },

        // Resolve once the saved-search list is known for this session: joins
        // an in-flight fetch, starts one if none has happened yet, and is a
        // no-op when the list is already loaded (oxjob #860).
        ensureSavedSearches({state, dispatch}) {
            if (savedSearchesInFlight) return savedSearchesInFlight
            if (state.savedSearchesLoaded) return Promise.resolve()
            return dispatch("fetchSavedSearches")
        },

        // read
        async openSavedSearch({state}, id) {
            const savedSearchToOpen = state.savedSearches.find((s => s.id === id))
            return await url.pushToRoute(
                navigation,
                url.urlObjectFromSearchUrl(savedSearchToOpen?.search_url)
            )
        },
        // update
        async updateSearchDescription({commit, dispatch, state}, {id, description}) {
            const oldSearchObj = state.savedSearches.find(s => s.id === id)
            const resp = await axios.put(
                apiBaseUrl + "/saved-search/" + id,
                {...oldSearchObj, description},
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSavedSearches") // have to update the list
            commit("snackbar", "Description updated", {root: true})
            return resp;
        },
        // update
        async updateSearchName({commit, dispatch, state}, {id, name}) {
            const oldSearchObj = state.savedSearches.find(s => s.id === id)
            const resp = await axios.put(
                apiBaseUrl + "/saved-search/" + id,
                {...oldSearchObj, name},
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSavedSearches") // have to update the list
            commit("snackbar", "Search renamed", {root: true})
            return resp;
        },

        // update
        async updateSearchUrl({commit, dispatch, state}, {id, search_url}) {
            state.isSaving = true
            const oldSearchObj = state.savedSearches.find(s => s.id === id)
            const resp = await axios.put(
                apiBaseUrl + "/saved-search/" + id,
                {...oldSearchObj, search_url},
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSavedSearches") // have to update the list
            commit("snackbar", "Search saved", {root: true})
            state.isSaving = false;
            return resp;
        },
        // update
        async updateSearchFrequency({commit, dispatch, state}, {id, alert_frequency}) {
            const oldSearchObj = state.savedSearches.find(s => s.id === id)
            const resp = await axios.put(
                apiBaseUrl + "/saved-search/" + id,
                {...oldSearchObj, alert_frequency},
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSavedSearches") // have to update the list
            commit("snackbar", "Alert frequency updated", {root: true})
            return resp;
        },
        // update
        async updateSearchAlert({commit, dispatch, state}, {id, has_alert}) {
            const oldSearchObj = state.savedSearches.find(s => s.id === id)
            let resp
            try {
                resp = await axios.put(
                    apiBaseUrl + "/saved-search/" + id,
                    {...oldSearchObj, has_alert},
                    axiosConfig({userAuth: true}),
                )
            } catch (e) {
                // The API refuses alerts it can't run, with the reason, e.g. a works
                // collection never gains new works (oxjob #1505). Say why.
                if (has_alert && e?.response?.status === 400 && e.response.data?.message) {
                    commit("snackbar", {msg: e.response.data.message, color: "error"}, {root: true})
                    return e.response
                }
                throw e
            }
            await dispatch("fetchSavedSearches") // have to update the list
            const snackbarString = has_alert ? "Alert added" : "Alert removed"
            commit("snackbar", snackbarString, {root: true});
            return resp;
        },


        // delete
        async deleteSavedSearch({commit, dispatch, rootState}, id) {
            rootState.isLoading = true
            const myUrl = apiBaseUrl + `/saved-search/${id}`
            const resp = await axios.delete(
                myUrl,
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSavedSearches") // have to update the list
            commit("snackbar", "Search deleted", {root: true})
            rootState.isLoading = false
            await url.pushToRoute(navigation, "/me/searches")
            commit("setActiveSearch", {});
            return resp;
        },

        // **************************************************
        // SERP VIEWS (saved table-column + stats configurations,
        // oxjobs #602/#626) — kind: 'columns' | 'facets'
        // **************************************************

        async fetchSerpViews({state}, kind = 'columns') {
            const resp = await axios.get(
                apiBaseUrl + "/serp-view?kind=" + kind,
                axiosConfig({userAuth: true})
            )
            const sorted = [...resp.data].sort((a, b) =>
                a.name.localeCompare(b.name)
            );
            if (kind === 'facets') state.facetViews = sorted;
            else state.columnViews = sorted;
        },
        async createSerpView({dispatch}, {entity_type, kind = 'columns', name, columns, sort_by}) {
            const id = shortUuid.generate()
            const resp = await axios.put(
                apiBaseUrl + "/serp-view/" + id,
                {entity_type, kind, name, columns, sort_by},
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSerpViews", kind)
            return resp;
        },
        async deleteSerpView({commit, dispatch}, {id, kind = 'columns'}) {
            const resp = await axios.delete(
                apiBaseUrl + `/serp-view/${id}`,
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSerpViews", kind)
            commit("snackbar", "View deleted", {root: true})
            return resp;
        },

        // delete (stays on SERP, strips ?id from URL)
        async unsaveCurrentSearch({commit, dispatch}, id) {
            const myUrl = apiBaseUrl + `/saved-search/${id}`
            await axios.delete(
                myUrl,
                axiosConfig({userAuth: true}),
            )
            await dispatch("fetchSavedSearches")
            commit("snackbar", "Search unsaved", {root: true})
            commit("setActiveSearch", {});
            // Strip ?id from current URL, stay on SERP
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.delete("id");
            await navigation.replace(newUrl.pathname + newUrl.search);
        },


    },
    getters: {
        userName: (state) => state.name,
        userId: (state) => state.id,
        userEmail: (state) => state.email,
        userAuthorId: (state) => state.authorId,
        userClaim: (state) => state.claim,
        // 'pending' = the verifier is checking it right now (a minute or so).
        // A needs_evidence claim is not pending: the user can send a new link
        // or claim another profile (#1466).
        pendingClaim: (state) =>
            state.claim && state.claim.decision === 'pending' ? state.claim : null,
        needsEvidenceClaim: (state) =>
            state.claim && state.claim.decision === 'needs_evidence' ? state.claim : null,
        claimEligibility: (state) => state.claimEligibility,
        claimCheckEmail: (state) => state.claimCheckEmail,
        verifiedOrcid: (state) => state.verifiedOrcid,
        canLogInWithOrcid: (state) => state.canLogInWithOrcid,
        hasAnyClaim: (state) => !!(state.authorId || (state.claim && state.claim.decision === 'pending')),
        apiKey: (state) => state.apiKey,
        userSavedSearches: (state) => state.savedSearches,
        savedSearchesLoaded: (state) => state.savedSearchesLoaded,
        userLive: (state) => state.userLive,
        userFromCache: (state) => state.userFromCache,
        userColumnViews: (state) => state.columnViews,
        userFacetViews: (state) => state.facetViews,
        isAdmin: (state) => state.isAdmin || state.email?.trim() === 'jalperin@sfu.ca',
        isLibrarian: (state) => state.isLibrarian,
        isSiteCurator: (state) => state.isSiteCurator,
        hasSiteWideAccess: (state, getters) => getters.isAdmin || state.isSiteCurator,
        isOrgOwner: (state) => state.organizationRole === 'owner',
        // Grant curation and the funder view ship dark (oxjob #3033): every new surface shows only when users-api
        // says this account has the feature (staff, beta accounts, and members of funder organizations).
        grantCurationEnabled: (state) => !!state.features?.grant_curation,
        organizationFunderIds: (state) => state.organizationFunderIds || [],
        // A funder curator: an owner or curator of an organization linked to funder records, with the feature on.
        isFunderCurator: (state, getters) => getters.grantCurationEnabled
            && (state.organizationFunderIds || []).length > 0
            && ['owner', 'curator'].includes(state.organizationRole),
        organizationId: (state) => state.organizationId,
        organizationName: (state) => state.organizationName,
        isUserSaving: (state) => state.isSaving,
        renameId: (state) => state.renameId,
        editAlertId: (state) => state.editAlertId,
        activeSearchId: (state) => state.activeSearchId,
        // Saved means the id is theirs AND the stored query is this page's query: after a
        // chip edit that kept ?id=, the star and bell no longer say "saved" while the alert
        // runs the old query (oxjob #2002, savedSearchIdentity.js).
        activeSearchObj: (state) => {
            const saved = state.savedSearches.find(s => s.id === state.activeSearchId)
            return saved && savedSearchQueryKey(saved.search_url, url.filterSearchRedirectQuery) === state.activeSearchKey
                ? saved : undefined
        },
        impersonatingUserId: (state) => state.impersonatingUserId,
        impersonatingUserName: (state) => state.impersonatingUserName,
        isImpersonating: (state) => !!state.impersonatingUserId,
    }
};
// Feature flags read outside a component: an account's flags (users-api, Admin ->
// Experimental) or this browser's localStorage `localFeatureFlags`, the offline fallback
// AdminExperimental writes. The store merges both when it loads a user; reading
// localStorage here too keeps a signed-out browser with a local flag consistent.
//
// This module imports nothing from the app: entityConfigs and facetConfigs read it, and
// importing the store here would close an import cycle through SearchBox. The store
// registers its getter instead (setFeatureFlagSource in store/index.js).

// Clinical trials (oxjob #3263): the entity is public since Launch A. The works side (the
// works filters `clinical_trials.*`, a work page's trials row, a trial page's "All linked
// works") waits for Launch B, when the works API serves those fields; until then this flag
// shows it. Launch B = delete the worksTrialFieldsVisible checks (facetConfigs.js,
// EntityNew.vue, EntityHeader.vue, ClinicalTrialBody.vue).
export const CLINICAL_TRIALS_FLAG = 'clinical_trials';
export const worksTrialFieldsVisible = () => isFeatureFlagOn(CLINICAL_TRIALS_FLAG);

let flagSource = null;

// This browser's own list, parsed once per change of the stored string (read in hot
// paths: facetConfigs, entity visibility).
let localRaw = null;
let localList = [];
function localFlags() {
    const raw = localStorage.getItem('localFeatureFlags') || '[]';
    if (raw !== localRaw) {
        localRaw = raw;
        try {
            const parsed = JSON.parse(raw);
            localList = Array.isArray(parsed) ? parsed : [];
        } catch {
            localList = [];
        }
    }
    return localList;
}

/** The store calls this once with a function returning its featureFlags getter. */
export function setFeatureFlagSource(fn) {
    flagSource = fn;
}

export function isFeatureFlagOn(name) {
    if (!name) return false;
    try {
        if (flagSource?.()?.[name]) return true;
    } catch {
        // store not ready yet: fall through to this browser's own list
    }
    try {
        // Inside the try: reading `localStorage` itself throws where storage is blocked.
        if (typeof localStorage === 'undefined') return false;
        return localFlags().includes(name);
    } catch {
        return false;
    }
}

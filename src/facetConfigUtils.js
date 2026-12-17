import {sortByKey} from "./util";
import {facetConfigs, facetCategories, facetCategoriesIcons} from "./facetConfigs";
import {canonicalPropertyKey} from "./metaCatalog";


const findExactFacetConfig = (entityType, key) =>
    facetConfigs().find(f => f.key === key && f.entityToFilter === entityType)

// The canonical key the server folds an alias to (#655). Search keys are left as
// typed: the search box owns their spelling (`default.search` stays the works
// search key, not `fulltext.search`; see url.stripSearchClauses). Except a search
// key whose canonical is its own exact mode: that field has no stemmed mode
// (raw affiliation, oxjob #400), so the old name folds to the one facet.
const canonicalFacetKey = (entityType, key) => {
    if (!/\.search(\.exact)?$/.test(key)) return canonicalPropertyKey(entityType, key)
    const canonical = canonicalPropertyKey(entityType, key)
    return canonical === `${key}.exact` ? canonical : key
}


/**
 * Get a specific facet configuration by entity type and key.
 * 
 * @param {string} entityType - The entity type (e.g., "works", "authors")
 * @param {string} key - The facet key to look up
 * @returns {Object|null} The facet configuration or null if not found
 */
const getFacetConfig = function (entityType, key) {
    if (!key || !entityType) return

    // Special case: relevance_score is a sort-only option that's dynamically available
    // when a search filter is applied. It's not a real facet in the configs array.
    // The UI components (NoviceSortButton, url.js) conditionally enable this
    // based on whether isSearchFilterApplied() returns true.
    if (key === "relevance_score") {
        return {
            key: "relevance_score",
            displayName: "Relevance score",
            icon: "mdi-magnify",
            type: "search",
        }
    }

    // Virtual "collection" facet — every v1 entity type supports a collection: filter,
    // resolved server-side in elastic-api against users-api. The chip itself
    // is render-only; new collections are created via the SERP collections dropdown
    // and /settings/collections, not through a chip picker. NoviceFilterChip
    // detects this key and (1) resolves the value via /collections/<id>, (2)
    // short-circuits the picker menu.
    if (key === "collection") {
        return {
            key: "collection",
            // Membership-predicate label; the API key stays `collection:`. Kept in
            // sync with the injected facet in facetConfigs.js (#356). titleCase() in
            // the chip renders this "In Collection".
            displayName: "In collection",
            icon: "mdi-folder-outline",
            type: "selectEntity",
            entityToFilter: entityType,
            entityToSelect: "collections",
        }
    }

    // Facets are keyed on the CANONICAL server key (#455). A key with no config of
    // its own may be an alias spelling (still valid on input: old URLs, saved
    // searches), so fall back to its canonical key via the server's alias map (#655).
    // Exact match goes first because a few configs are keyed on an alias on
    // purpose (the works `cites` and `is_oa` columns); filters fold those to
    // canonical separately, in canonicalFilterKey().
    const myFacetConfig = findExactFacetConfig(entityType, key)
        ?? findExactFacetConfig(entityType, canonicalFacetKey(entityType, key))
    if (!myFacetConfig) {
        const msg = `openAlex error: getFacetConfig(): no facet found for '${entityType}' filter "${key}"`
        console.log(msg)
        return null
    }
    return myFacetConfig
}


// Filter keys an older GUI wrote that the API no longer accepts (or soon won't), so
// old links and saved searches would get the API's 400 without this fold.
// `awards.funder.id`: the works funder filter from Nov 2025 to Jan 2026, when
// 389850a1 moved it to funders.id (ZD 6488, oxjob #1086).
// `parent_works.relationship`: renamed parent_works.link_type on 7 Dec 2026; the API
// translates the old name only until 1 Mar 2027 (oxjob #2481, #2724).
const LEGACY_FILTER_KEYS = {
    works: {
        "awards.funder.id": "funders.id",
        "parent_works.relationship": "parent_works.link_type",
    },
}


/**
 * The key a filter should carry: the canonical server key when the key is an
 * alias the server folds to it AND the GUI has a facet for the canonical key
 * (`openalex` -> `ids.openalex`, `is_oa` -> `open_access.is_oa` on works),
 * otherwise the key unchanged. Chips, re-serialized URLs and OQL all speak
 * canonical; aliases are only ever folded on input (#655).
 *
 * @param {string} entityType
 * @param {string} key
 * @returns {string}
 */
const canonicalFilterKey = function (entityType, key) {
    const legacy = LEGACY_FILTER_KEYS[entityType]?.[key]
    if (legacy) return legacy
    const canonical = canonicalFacetKey(entityType, key)
    return (canonical !== key && findExactFacetConfig(entityType, canonical)) ? canonical : key
}


/**
 * Find facet configurations matching a search string.
 * 
 * @param {string} entityType - The entity type to filter by
 * @param {string} searchString - The search string to match against display names
 * @returns {Array} Sorted array of matching facet configurations
 */
const findFacetConfigs = function (entityType, searchString) {
    const ret = facetConfigs(entityType)
        .filter(c => {
            return c.entityToFilter === entityType
        })
        .filter(c => {
            return c.displayName.toLowerCase().match(searchString?.toLowerCase())
        })

    const sorted = sortByKey(ret, "displayName")
    return sorted
}


/**
 * Get facets organized by category for a given entity type.
 * 
 * @param {string} entityType - The entity type
 * @param {string} searchString - Optional search string to filter facets
 * @param {Array} includeOnlyTypes - Optional array of facet types to include
 * @param {Array} excludeFiltersByKey - Optional array of facet keys to exclude
 * @returns {Array} Array of category objects with their facet configurations
 */
const facetsByCategory = function (
    entityType,
    searchString = "",
    includeOnlyTypes = [],
    excludeFiltersByKey = [],
    { semanticSearchOnly = false } = {},
) {
    const filtered = facetConfigs(entityType)
        .filter(c => {
            return !searchString || facetSearchText(c).includes(searchString.toLowerCase())
        })
        .filter(c => {
            return !includeOnlyTypes.length || includeOnlyTypes.includes(c.type)
        })
        .filter(c => {
            return !excludeFiltersByKey.length || !excludeFiltersByKey.includes(c.key)
        })
        .filter(c => {
            return !semanticSearchOnly || c.semanticSearchAllowed
        })
        // hideFromPicker facets stay resolvable via getFacetConfig (for chip/URL
        // rendering of legacy keys like title.search) but never appear in any of the
        // unified categorized pickers — they're redundant duplicates. (oxjob #505)
        .filter(c => !c.hideFromPicker)

    if (!facetCategories[entityType]) return []

    return facetCategories[entityType].map(categoryName => {
        const myFacets = filtered.filter(f => {
            return f.category === categoryName
        })

        return {
            displayName: categoryName,
            icon: facetCategoriesIcons[categoryName],
            filterConfigs: myFacets,
        }
    })
        .filter(categoryObj => {
            return categoryObj.filterConfigs.length > 0
        })
}


/**
 * The column a facet's groups are counted by: its own key, unless the config names a
 * `groupByKey` whose groups are the ones the facet lists. The Publisher facet filters on
 * host_organization_lineage but groups by publisher_lineage: that lineage also holds the
 * institutions that run repositories, which ranked as publishers (NIH, GBIF, arXiv; #3642).
 */
function groupByColumn(entityType, key) {
    const [column, ...options] = String(key).split(":")   // `:include_unknown` stays on
    const groupColumn = findExactFacetConfig(entityType, column)?.groupByKey ?? column
    return [groupColumn, ...options].join(":")
}


/** What a field picker's search box matches: the field's name, and its other words if it has any. */
function facetSearchText(config) {
    return [config?.displayName, config?.searchWords].filter(Boolean).join(" ").toLowerCase()
}


export {
    getFacetConfig,
    groupByColumn,
    facetSearchText,
    canonicalFilterKey,
    findFacetConfigs,
    facetsByCategory,
}

/**
 * The name a facet itself gives a filter value, or null when it gives none (then the name
 * comes from the value's entity): a closed list's own names (a trial's phase "3" is
 * "Phase 3"), and what the null filter means ("Not stated"), never the word "null".
 */
export function facetValueOwnName(facetConfig, value) {
    const key = String(value).toLowerCase();
    const names = facetConfig?.valueDisplayNames;
    if (names && Object.hasOwn(names, key)) return names[key];
    return key === "null" ? (facetConfig?.displayNullAs ?? null) : null;
}

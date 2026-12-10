// Clinical trials' facets (filters, sorts, group-bys, columns and entity-page rows),
// built from the schema contract (oxjob #3263). Every contract field the API can filter,
// sort or group by gets a facet; FACET_OVERRIDES adds what the contract can't say (label,
// category, icon, which entity a value picks, how to read it from a record). When the
// schema changes, rerun scripts/gen-clinical-trials-fields.mjs: a new field gets a plain
// facet, a dropped one disappears, and the unit test names any override left behind.
import countryCodeLookup from 'country-code-lookup';
import { CONTRACT_FIELDS, VIRTUAL_FIELDS } from './contractFields';
import { CLINICAL_TRIALS_FLAG } from '@/featureFlags';

export const TRIALS = 'clinical-trials';

// ---------- reading a record ----------

const list = (v) => (Array.isArray(v) ? v : []);

// "assigned or raw": an organization is our institution with id null until matched, the
// printed name beside it. Rows link the matched ones and print the rest.
export const orgItem = (o) => {
    if (!o) return null;
    const inst = o.institution || {};
    const name = inst.id ? inst.display_name : (o.raw_institution_name || inst.display_name);
    return name ? { id: inst.id || null, display_name: name } : null;
};
const orgItems = (os) => list(os).map(orgItem).filter(Boolean);

export const countryItem = (code) => {
    if (!code) return null;
    const upper = String(code).toUpperCase();
    let name = upper;
    try {
        name = countryCodeLookup.byIso(upper)?.country || upper;
    } catch { /* unknown code: show it */ }
    return { id: `https://openalex.org/countries/${upper}`, display_name: name };
};
const countryItems = (codes) => [...new Set(list(codes))].map(countryItem).filter(Boolean);

const names = (xs) => list(xs).map((x) => x?.display_name).filter(Boolean);
const uniq = (xs) => [...new Set(xs.filter(Boolean))];

// An investigator as a byline entry: the author (linked when matched) with their roles,
// which EntityDatumRow prints after the name as it does a work author's CRediT roles.
export const investigatorItem = (inv) => {
    if (!inv) return null;
    const name = inv.author?.id ? inv.author.display_name : (inv.raw_author_name || inv.author?.display_name);
    if (!name) return null;
    return {
        id: inv.author?.id || null,
        display_name: name,
        contributor_roles: list(inv.contributor_roles),
    };
};

// A works list on a trial is bare ids; a row shows how many and links each.
const workIds = (ids) => list(ids).map((id) => ({ id, display_name: String(id).replace(/^https?:\/\/openalex\.org\//, '') }));

// ---------- the overrides ----------

// Keyed by the contract path. `skip` leaves a contract field without a facet (a
// duplicate of another filter, or one the injected generic facets already cover).
// Anything else is merged over the facet derived from the contract.
export const FACET_OVERRIDES = {
    id: { displayName: 'OpenAlex ID', category: 'ids', type: 'search' },
    doi: { displayName: 'DOI', category: 'ids', type: 'search', isId: true, extractFn: (t) => t.doi },
    registration_number: {
        displayName: 'registration number', category: 'ids', type: 'search',
        extractFn: (t) => t.registration_number,
    },
    display_name: {
        displayName: 'title', category: 'other', type: 'search', isIdentityColumn: true,
        actions: ['sort', 'column'], extractFn: (t) => t.display_name,
    },
    scientific_title: {
        displayName: 'scientific title', category: 'other', type: 'search', actions: ['column'],
        extractFn: (t) => t.scientific_title,
    },
    acronym: { displayName: 'acronym', category: 'other', type: 'search', extractFn: (t) => t.acronym },
    alternate_titles: {
        displayName: 'other title', category: 'other', type: 'search', actions: [],
        extractFn: (t) => list(t.alternate_titles),
    },

    // design
    'study_designs[].id': {
        displayName: 'study design', category: 'design', entityToSelect: 'study-designs',
        icon: 'mdi-flask-outline', popular: ['filter', 'group_by'],
        extractFn: (t) => list(t.study_designs).filter((d) => d?.display_name),
    },
    'phases[].id': {
        displayName: 'phase', category: 'design', entityToSelect: 'trial-phases',
        icon: 'mdi-stairs', popular: ['filter', 'group_by'], extractFn: (t) => names(t.phases),
    },
    'status.id': {
        displayName: 'status', category: 'design', entityToSelect: 'trial-statuses',
        icon: 'mdi-progress-check', popular: ['filter', 'group_by'],
        extractFn: (t) => t.status?.display_name ?? null,
    },
    'last_known_status.id': {
        displayName: 'last known status', category: 'design', entityToSelect: 'trial-statuses',
        icon: 'mdi-progress-question', extractFn: (t) => t.last_known_status?.display_name ?? null,
    },
    'interventions[].type.id': {
        displayName: 'intervention type', category: 'design', entityToSelect: 'intervention-types',
        icon: 'mdi-pill', popular: ['filter', 'group_by'],
        extractFn: (t) => uniq(list(t.interventions).map((i) => i?.type?.display_name)),
    },
    'arms[].type': {
        displayName: 'arm type', category: 'design', icon: 'mdi-call-split',
        extractFn: (t) => uniq(list(t.arms).map((a) => a?.type)),
    },
    registrations_count: { displayName: 'registrations count', category: 'ids', icon: 'mdi-counter' },

    // what it studies
    conditions: {
        displayName: 'condition', category: 'aboutness', type: 'search', actions: ['column'],
        icon: 'mdi-stethoscope', extractFn: (t) => list(t.conditions),
    },
    interventions: {
        displayName: 'intervention', category: 'aboutness', type: 'search', actions: ['column'],
        icon: 'mdi-pill', extractFn: (t) => list(t.interventions).map((i) => i?.display_name).filter(Boolean),
    },
    primary_outcomes: {
        displayName: 'primary outcome', category: 'aboutness', type: 'search', actions: [],
        icon: 'mdi-target', extractFn: (t) => list(t.primary_outcomes).map((o) => o?.measure).filter(Boolean),
    },
    secondary_outcomes: {
        displayName: 'secondary outcome', category: 'aboutness', type: 'search', actions: [],
        icon: 'mdi-target', extractFn: (t) => list(t.secondary_outcomes).map((o) => o?.measure).filter(Boolean),
    },
    other_outcomes: {
        displayName: 'other outcome', category: 'aboutness', type: 'search', actions: [],
        icon: 'mdi-target', extractFn: (t) => list(t.other_outcomes).map((o) => o?.measure).filter(Boolean),
    },
    'mesh[].descriptor_ui': {
        displayName: 'MeSH term', category: 'aboutness', icon: 'mdi-tag-outline',
        extractFn: (t) => uniq(list(t.mesh).map((m) => m?.descriptor_name)),
    },

    // sponsors, funders and grants
    'lead_sponsor.institution.id': {
        displayName: 'lead sponsor', category: 'sponsor', entityToSelect: 'institutions',
        icon: 'mdi-domain', isManyOptions: true, popular: ['filter', 'group_by'],
        extractFn: (t) => {
            const o = orgItem(t.lead_sponsor);
            return o ? [o] : [];
        },
    },
    'lead_sponsor.institution.type': {
        displayName: 'lead sponsor type', category: 'sponsor', entityToSelect: 'institution-types',
        icon: 'mdi-domain', popular: ['filter', 'group_by'],
        extractFn: (t) => t.lead_sponsor?.institution?.type ?? null,
    },
    'lead_sponsor.institution.country_code': {
        displayName: 'lead sponsor country', category: 'sponsor', entityToSelect: 'countries', isCountry: true,
        icon: 'mdi-earth', extractFn: (t) => countryItems([t.lead_sponsor?.institution?.country_code]),
    },
    'lead_sponsor.institution.lineage': {
        displayName: 'lead sponsor (with parents)', category: 'sponsor', entityToSelect: 'institutions',
        icon: 'mdi-domain', isManyOptions: true,
    },
    'lead_sponsor.institution.ror': { displayName: 'lead sponsor ROR', category: 'sponsor', type: 'search' },
    'collaborators[].institution.id': {
        displayName: 'collaborator', category: 'sponsor', entityToSelect: 'institutions',
        icon: 'mdi-handshake-outline', isManyOptions: true, extractFn: (t) => orgItems(t.collaborators),
    },
    'collaborators[].institution.type': {
        displayName: 'collaborator type', category: 'sponsor', entityToSelect: 'institution-types', icon: 'mdi-handshake-outline',
    },
    'collaborators[].institution.country_code': {
        displayName: 'collaborator country', category: 'sponsor', entityToSelect: 'countries', isCountry: true, icon: 'mdi-earth',
    },
    'collaborators[].institution.lineage': {
        displayName: 'collaborator (with parents)', category: 'sponsor', entityToSelect: 'institutions', isManyOptions: true,
    },
    'collaborators[].institution.ror': { displayName: 'collaborator ROR', category: 'sponsor', type: 'search' },
    'funders[].ror': { displayName: 'funder ROR', category: 'sponsor', type: 'search' },
    'funders[].id': {
        displayName: 'funder', category: 'sponsor', entityToSelect: 'funders', icon: 'mdi-cash-multiple',
        isManyOptions: true, extractFn: (t) => list(t.funders).filter((f) => f?.id || f?.display_name),
    },
    'awards[].id': {
        displayName: 'grant', category: 'sponsor', entityToSelect: 'awards', icon: 'mdi-cash-multiple',
        isManyOptions: true,
        extractFn: (t) => list(t.awards).map((a) => (a?.id
            ? { id: a.id, display_name: a.display_name || a.funder_award_id || a.id }
            : null)).filter(Boolean),
    },

    // investigators
    'investigators[].author.id': {
        displayName: 'investigator', category: 'investigator', entityToSelect: 'authors',
        icon: 'mdi-account-outline', isManyOptions: true, popular: ['filter'],
        extractFn: (t) => list(t.investigators).map(investigatorItem).filter(Boolean),
    },
    'investigators[].author.orcid': { displayName: 'investigator ORCID', category: 'investigator', type: 'search' },
    'investigators[].contributor_roles[].id': {
        displayName: 'investigator role', category: 'investigator', entityToSelect: 'contributor-roles', icon: 'mdi-account-cog-outline',
    },
    'investigators[].institutions[].id': {
        displayName: 'investigator institution', category: 'investigator', entityToSelect: 'institutions', isManyOptions: true,
    },
    'investigators[].institutions[].lineage': {
        displayName: 'investigator institution (with parents)', category: 'investigator', entityToSelect: 'institutions', isManyOptions: true,
    },
    'investigators[].institutions[].type': {
        displayName: 'investigator institution type', category: 'investigator', entityToSelect: 'institution-types',
    },
    'investigators[].institutions[].country_code': {
        displayName: 'investigator institution country', category: 'investigator', entityToSelect: 'countries', isCountry: true,
    },
    'investigators[].institutions[].ror': { displayName: 'investigator institution ROR', category: 'investigator', type: 'search' },
    'investigators[].countries': {
        displayName: 'investigator country', category: 'investigator', entityToSelect: 'countries', isCountry: true,
    },

    // places
    sites_count: { displayName: 'sites count', category: 'geo', icon: 'mdi-map-marker-multiple-outline', popular: ['sort'] },
    'sites[].institution.id': {
        displayName: 'site', category: 'geo', entityToSelect: 'institutions', icon: 'mdi-hospital-building', isManyOptions: true,
    },
    'sites[].institution.lineage': {
        displayName: 'site (with parents)', category: 'geo', entityToSelect: 'institutions', isManyOptions: true,
    },
    'sites[].institution.type': { displayName: 'site type', category: 'geo', entityToSelect: 'institution-types' },
    'sites[].institution.country_code': { skip: true }, // the same as sites[].country_code
    'sites[].institution.ror': { displayName: 'site ROR', category: 'geo', type: 'search' },
    'sites[].country_code': {
        displayName: 'site country', category: 'geo', entityToSelect: 'countries', isCountry: true, icon: 'mdi-earth',
    },
    countries: {
        displayName: 'country', category: 'geo', entityToSelect: 'countries', isCountry: true, icon: 'mdi-earth',
        popular: ['filter', 'group_by'], extractFn: (t) => countryItems(t.countries),
    },
    countries_distinct_count: { displayName: 'countries count', category: 'geo', icon: 'mdi-earth' },
    'institutions[].id': {
        displayName: 'institution (any role)', category: 'institution', entityToSelect: 'institutions',
        icon: 'mdi-town-hall', isManyOptions: true,
        extractFn: (t) => list(t.institutions).filter((i) => i?.id),
    },
    'institutions[].lineage': {
        displayName: 'institution (any role, with parents)', category: 'institution', entityToSelect: 'institutions', isManyOptions: true,
    },
    'institutions[].type': { displayName: 'institution type (any role)', category: 'institution', entityToSelect: 'institution-types' },
    'institutions[].country_code': {
        displayName: 'institution country (any role)', category: 'institution', entityToSelect: 'countries', isCountry: true,
    },
    'institutions[].ror': { displayName: 'institution ROR (any role)', category: 'institution', type: 'search' },
    institutions_distinct_count: { displayName: 'institutions count', category: 'institution' },

    // dates: the year filters; the dates themselves sort and show
    registration_year: { displayName: 'registration year', category: 'dates', isDate: true, popular: ['filter', 'sort'] },
    registration_date: { displayName: 'registration date', category: 'dates', isDate: true, extractFn: (t) => t.registration_date },
    start_year: { displayName: 'start year', category: 'dates', isDate: true, popular: ['filter', 'sort', 'group_by'] },
    start_date: { displayName: 'start date', category: 'dates', isDate: true, extractFn: (t) => t.start_date },
    start_date_is_estimated: { displayName: 'start date is estimated', category: 'dates' },
    primary_completion_year: { displayName: 'primary completion year', category: 'dates', isDate: true },
    primary_completion_date: {
        displayName: 'primary completion date', category: 'dates', isDate: true, extractFn: (t) => t.primary_completion_date,
    },
    primary_completion_date_is_estimated: { displayName: 'primary completion date is estimated', category: 'dates' },
    completion_year: { displayName: 'completion year', category: 'dates', isDate: true },
    completion_date: { displayName: 'completion date', category: 'dates', isDate: true, extractFn: (t) => t.completion_date },
    completion_date_is_estimated: { displayName: 'completion date is estimated', category: 'dates' },
    results_posted_year: { displayName: 'results posted year', category: 'dates', isDate: true },
    results_posted_date: {
        displayName: 'results posted date', category: 'dates', isDate: true, extractFn: (t) => t.results_posted_date,
    },
    status_verified_date: { displayName: 'status verified date', category: 'dates', isDate: true },
    created_date: { displayName: 'created date', category: 'dates', isDate: true, actions: ['sort'] },
    updated_date: { displayName: 'updated date', category: 'dates', isDate: true, actions: ['sort'] },

    // size and who can join
    enrollment: { displayName: 'enrollment', category: 'other', icon: 'mdi-account-group-outline', popular: ['sort'] },
    enrollment_is_estimated: { displayName: 'enrollment is estimated', category: 'other' },
    'eligibility.accepts_female': { displayName: 'accepts women', category: 'eligibility' },
    'eligibility.accepts_male': { displayName: 'accepts men', category: 'eligibility' },
    'eligibility.accepts_healthy_volunteers': { displayName: 'accepts healthy volunteers', category: 'eligibility' },
    'eligibility.accepts_children': { displayName: 'accepts children (under 18)', category: 'eligibility', popular: ['filter'] },
    'eligibility.accepts_adults': { displayName: 'accepts adults (18-64)', category: 'eligibility' },
    'eligibility.accepts_older_adults': { displayName: 'accepts older adults (65+)', category: 'eligibility' },
    'eligibility.minimum_age_years': { displayName: 'minimum age (years)', category: 'eligibility' },
    'eligibility.maximum_age_years': { displayName: 'maximum age (years)', category: 'eligibility' },

    // links to works
    cited_by_count: { skip: true }, // injected for every entity (facetConfigs.js citedByCountFilters)
    results_works_count: { displayName: 'results works count', category: 'citation', icon: 'mdi-file-check-outline', popular: ['sort'] },
    results_works: {
        displayName: 'results work', category: 'citation', entityToSelect: 'works', isManyOptions: true,
        extractFn: (t) => workIds(t.results_works),
    },
    protocol_works_count: { displayName: 'protocol works count', category: 'citation', icon: 'mdi-file-document-edit-outline' },
    protocol_works: {
        displayName: 'protocol work', category: 'citation', entityToSelect: 'works', isManyOptions: true,
        extractFn: (t) => workIds(t.protocol_works),
    },
    registration_works_count: { displayName: 'registration works count', category: 'citation' },
    registration_works: {
        displayName: 'registration work', category: 'citation', entityToSelect: 'works', isManyOptions: true,
        extractFn: (t) => workIds(t.registration_works),
    },
    referenced_works_count: { displayName: 'referenced works count', category: 'citation' },
    referenced_works: {
        displayName: 'referenced work', category: 'citation', entityToSelect: 'works', isManyOptions: true,
        extractFn: (t) => workIds(t.referenced_works),
    },

    // filters on the primary registration repeat the trial's own
    'primary_registration.registration_number': { skip: true },
    'primary_registration.doi': { skip: true },
    'registrations[].registration_number': {
        displayName: 'any registration number', category: 'ids', type: 'search',
        extractFn: (t) => list(t.registrations).map((r) => r?.registration_number).filter(Boolean),
    },
    'registrations[].doi': { displayName: 'any registration DOI', category: 'ids', type: 'search' },
    'registrations[].source.id': {
        displayName: 'registry', category: 'ids', entityToSelect: 'sources', icon: 'mdi-database-outline',
        extractFn: (t) => list(t.registrations).map((r) => r?.source).filter((src) => src?.display_name),
    },
    'registrations[].status.id': {
        displayName: 'status in any registry', category: 'design', entityToSelect: 'trial-statuses', icon: 'mdi-progress-check',
    },
};

// Registry numbers filter as ids.<registry>; the contract writes the key once.
const REGISTRY_ID_KEYS = ['nct', 'isrctn', 'eudract', 'ctis', 'chictr'];
const REGISTRY_LABELS = { nct: 'NCT number', isrctn: 'ISRCTN', eudract: 'EudraCT number', ctis: 'CTIS number', chictr: 'ChiCTR number' };

// Filters the API serves that aren't fields (the contract's `virtual` list): labels for
// the boolean ones. Date ranges (from_/to_) aren't facets; the year ranges cover them.
const VIRTUAL_FACETS = {
    has_posted_results: { displayName: 'has posted results', category: 'citation', icon: 'mdi-file-check-outline', popular: ['filter'] },
    has_doi: { displayName: 'has DOI', category: 'ids', icon: 'mdi-identifier' },
};

// Search filters (SCHEMA § 10), beside the box's own `search=`.
export const SEARCH_FACETS = [
    { key: 'display_name.search', displayName: 'title search' },
    { key: 'conditions.search', displayName: 'conditions search' },
    { key: 'interventions.search', displayName: 'interventions search' },
    { key: 'outcomes.search', displayName: 'outcomes search' },
];

// Facet keys drop the list markers: `phases[].id` filters as `phases.id`.
export const facetKey = (path) => path.replace(/\[\]/g, '');

const DEFAULT_ICONS = {
    search: 'mdi-magnify', design: 'mdi-flask-outline', aboutness: 'mdi-lightbulb-outline', sponsor: 'mdi-domain',
    investigator: 'mdi-account-outline', geo: 'mdi-map-marker-outline', institution: 'mdi-town-hall',
    citation: 'mdi-format-quote-close', dates: 'mdi-calendar-range', eligibility: 'mdi-account-check-outline',
    ids: 'mdi-identifier', other: 'mdi-dots-horizontal',
};

// The facet type a contract field implies: numbers are ranges, an id that picks an
// entity (or anything the API groups by) is a select, the rest a text match.
function derivedType(field, override) {
    if (field.type === 'integer' || field.type === 'number') return 'range';
    if (field.type === 'boolean') return 'boolean';
    if (field.group_by || override.entityToSelect || override.isCountry) return 'selectEntity';
    return 'search';
}

// Exact dates sort and show; filtering by date runs through the year ranges.
const isDatePath = (path) => /_date$/.test(path);

function derivedActions(field) {
    const actions = [];
    if (field.filter && !isDatePath(field.path)) actions.push('filter');
    if (field.sort) actions.push('sort');
    if (field.group_by) actions.push('group_by');
    return actions;
}

// A plain reader for a contract path with no override: the value at the path, read
// through lists, so `investigators[].countries` gives every investigator's countries.
function pathReader(path) {
    const parts = path.split('.');
    return (record) => {
        let values = [record];
        let sawList = false;
        for (const part of parts) {
            const isList = part.endsWith('[]');
            const name = isList ? part.slice(0, -2) : part;
            values = values.flatMap((v) => {
                const next = v?.[name];
                if (isList || Array.isArray(next)) {
                    sawList = true;
                    return list(next);
                }
                return next === undefined ? [] : [next];
            });
        }
        if (sawList) return uniq(values.filter((v) => v !== null && typeof v !== 'object'));
        return values.length ? values[0] : null;
    };
}

function humanize(path) {
    return facetKey(path).replace(/\.id$/, '').replace(/[._]/g, ' ').trim();
}

/** The facet configs for /clinical-trials, from the contract and FACET_OVERRIDES. */
let builtTrialFacets = null;
export function clinicalTrialFacetConfigs() {
    // Pure and fixed for the bundle's contract: build once (facetConfigs() runs often).
    if (!builtTrialFacets) builtTrialFacets = buildTrialFacets();
    return builtTrialFacets;
}

function buildTrialFacets() {
    const out = [];
    for (const field of CONTRACT_FIELDS) {
        const override = FACET_OVERRIDES[field.path] || {};
        if (override.skip) continue;
        // Classifier fields arrive later (topics, keywords, SDGs): no facet until they fill.
        if (field.fills === 'later') continue;
        if (field.path === 'ids.<registry>') {
            for (const reg of REGISTRY_ID_KEYS) {
                out.push({
                    key: `ids.${reg}`, entityToFilter: TRIALS, displayName: REGISTRY_LABELS[reg], type: 'search',
                    category: 'ids', actions: ['filter'], actionsPopular: [], icon: 'mdi-identifier',
                    extractFn: (t) => t.ids?.[reg] ?? null,
                });
            }
            continue;
        }
        const offered = field.filter || field.sort || field.group_by;
        if (!offered && !FACET_OVERRIDES[field.path]) continue;
        const { popular, ...rest } = override;
        const actions = [...(rest.actions ?? derivedActions(field))];
        const extractFn = rest.extractFn ?? (offered ? pathReader(field.path) : undefined);
        if (extractFn && !actions.includes('column')) actions.push('column');
        const category = rest.category ?? 'other';
        out.push({
            key: facetKey(field.path),
            entityToFilter: TRIALS,
            type: derivedType(field, rest),
            icon: DEFAULT_ICONS[category],
            displayName: humanize(field.path),
            ...rest,
            category,
            actions,
            actionsPopular: (popular || []).filter((a) => actions.includes(a)),
            extractFn,
            contractPath: field.path,
        });
    }
    for (const v of VIRTUAL_FIELDS) {
        const label = VIRTUAL_FACETS[v.name];
        if (!label || v.fills === 'later') continue;
        const { popular, ...rest } = label;
        const actions = v.kind.filter((k) => k === 'filter' || k === 'group_by');
        out.push({
            key: v.name, entityToFilter: TRIALS, type: 'boolean', ...rest, actions,
            actionsPopular: (popular || []).filter((a) => actions.includes(a)),
        });
    }
    for (const s of SEARCH_FACETS) {
        out.push({
            ...s, entityToFilter: TRIALS, type: 'search', category: 'search', actions: ['filter'],
            actionsPopular: s.key === 'display_name.search' ? ['filter'] : [], icon: 'mdi-magnify',
        });
    }
    return out;
}

// ---------- the works side ----------

// One row per trial on a work page: "NCT01131676 (results, citation)", linked when
// OpenAlex holds the trial. The works field has one entry per (trial, link type).
export function workTrialItems(work) {
    const byTrial = new Map();
    for (const link of list(work?.clinical_trials)) {
        const number = list(link?.registration_numbers)[0];
        if (!number && !link?.id) continue;
        const key = link.id || number;
        if (!byTrial.has(key)) byTrial.set(key, { id: link.id || null, number: number || link.id, types: [] });
        if (link.link_type && !byTrial.get(key).types.includes(link.link_type)) byTrial.get(key).types.push(link.link_type);
    }
    return [...byTrial.values()].map((t) => ({
        id: t.id,
        display_name: t.types.length ? `${t.number} (${t.types.join(', ')})` : t.number,
    }));
}

/** The works filters and rows for a work's links to trials, behind the trials flag. */
export function worksClinicalTrialFacetConfigs() {
    const base = { entityToFilter: 'works', featureFlag: CLINICAL_TRIALS_FLAG, category: 'citation' };
    return [
        {
            ...base, key: 'clinical_trials.id', displayName: 'clinical trial', type: 'selectEntity',
            entityToSelect: TRIALS, isManyOptions: true, actions: ['filter', 'group_by', 'column'], actionsPopular: [],
            icon: 'mdi-clipboard-pulse-outline', extractFn: workTrialItems,
        },
        {
            ...base, key: 'clinical_trials.link_type', displayName: 'clinical trial link type', type: 'selectEntity',
            actions: ['filter', 'group_by'], actionsPopular: [], icon: 'mdi-link-variant',
        },
        {
            ...base, key: 'clinical_trials.registration_numbers', displayName: 'clinical trial registration number',
            type: 'search', category: 'ids', actions: ['filter'], actionsPopular: [], icon: 'mdi-identifier',
        },
        {
            ...base, key: 'cited_by_clinical_trial_count', displayName: 'cited by clinical trials count', type: 'range',
            actions: ['filter', 'sort', 'column'], actionsPopular: [], icon: 'mdi-clipboard-pulse-outline',
            isDisplayedAsCount: true, extractFn: (w) => w.cited_by_clinical_trial_count ?? null,
        },
    ];
}

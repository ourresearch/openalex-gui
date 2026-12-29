// Clinical trials' facets (filters, sorts, group-bys, columns and entity-page rows),
// built from the schema contract (oxjob #3263). Every contract field the API can filter,
// sort or group by gets a facet; FACET_OVERRIDES adds what the contract can't say (label,
// category, icon, which entity a value picks, how to read it from a record). When the
// schema changes, rerun scripts/gen-clinical-trials-fields.mjs: a new field gets a plain
// facet, a dropped one disappears, and the unit test names any override left behind.
import countryCodeLookup from 'country-code-lookup';
import { CONTRACT_FIELDS, VIRTUAL_FIELDS, VOCABULARIES } from './contractFields';
import { PHASE_NAMES, MASKING_NAMES, phasesLabel, maskingLabel, leadSponsor } from './trialPage';
import * as openalexId from '@/openalexId';

const TRIALS = 'clinical-trials';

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

// The Sponsors row: one list, the lead first and marked "lead" when the trial has others
// (contract v2). No mark when the registry names several sponsors and none as lead
// (is_lead null, v2.1), nor on a sole sponsor, who is the lead by definition.
export const sponsorItems = (t) => {
    const rows = list(t?.sponsors).map((s) => ({ item: orgItem(s), isLead: s?.is_lead === true })).filter((r) => r.item);
    const ordered = [...rows.filter((r) => r.isLead), ...rows.filter((r) => !r.isLead)];
    return ordered.map((r) => (rows.length > 1 && r.isLead ? { ...r.item, datumNote: 'lead' } : r.item));
};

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
const workIds = (ids) => list(ids).map((id) => ({ id, display_name: openalexId.toDisplayFormat(id, 'short') ?? String(id) }));

// A field whose values are the numbers 0-4 with a name each (phase, masking): a select
// of those values, labelled, searched locally, with no entity behind it.
const numberChoices = (namesByNumber) => ({
    type: 'selectEntity',
    isStringOnly: true,
    valueDisplayNames: Object.fromEntries(Object.entries(namesByNumber).map(([n, name]) => [String(n), name])),
    localOptions: Object.entries(namesByNumber).map(([n, name]) => ({ id: String(n), display_name: name })),
    displayNullAs: 'Not stated',
});

// As on works and authors (oxjob #594), the plain word ("sponsor") is the lineage filter, an
// institution with its parts, and the id alone is "exact sponsor". A table column and a row
// on a trial's page show the sponsor itself, so they keep the plain word.
const exactInstitution = (word) => ({
    displayName: `exact ${word}`, displayNameOnEntityPage: word, column: { label: word },
});

// ---------- the overrides ----------

// Keyed by the contract path. `skip` leaves a contract field without a facet (a
// duplicate of another filter, or one the injected generic facets already cover).
// Anything else is merged over the facet derived from the contract, so list only what
// the derivation can't give: the type, a label read off the path, the category's icon,
// the actions and a reader for a filterable path are derived (buildTrialFacets).
export const FACET_OVERRIDES = {
    id: { displayName: 'OpenAlex ID', category: 'ids' },
    doi: { displayName: 'DOI', category: 'ids', isId: true },
    registration_number: { category: 'ids' },
    display_name: { displayName: 'title', isIdentityColumn: true },
    scientific_title: { extractFn: (t) => t.scientific_title },
    alternate_titles: { displayName: 'other title', extractFn: (t) => list(t.alternate_titles) },

    // Our classifiers' fields, as on works (oxjob #4249). The API opens them with its `classifiers` step.
    'primary_topic.id': {
        displayName: 'topic', category: 'aboutness', entityToSelect: 'topics', isManyOptions: true,
        icon: 'mdi-tag-outline', popular: ['filter', 'group_by'],
    },
    'primary_topic.subfield.id': {
        displayName: 'subfield', category: 'aboutness', entityToSelect: 'subfields', isManyOptions: true, icon: 'mdi-tag-outline',
    },
    'primary_topic.field.id': {
        displayName: 'field', category: 'aboutness', entityToSelect: 'fields', isManyOptions: true, icon: 'mdi-tag-outline',
    },
    'primary_topic.domain.id': {
        displayName: 'domain', category: 'aboutness', entityToSelect: 'domains', isManyOptions: true, icon: 'mdi-tag-outline',
    },
    'topics[].id': {
        displayName: 'topics', category: 'aboutness', entityToSelect: 'topics', isManyOptions: true, icon: 'mdi-tag-outline',
        extractFn: (t) => list(t.topics),
    },
    'topics[].subfield.id': { skip: true },   // "any topic subfield" and its two siblings: API only, as on works
    'topics[].field.id': { skip: true },
    'topics[].domain.id': { skip: true },
    'keywords[].id': {
        displayName: 'keyword', category: 'aboutness', entityToSelect: 'keywords', isManyOptions: true, icon: 'mdi-tag-outline',
        popular: ['filter', 'group_by'], extractFn: (t) => list(t.keywords),
    },
    'sustainable_development_goals[].id': {
        displayName: 'SDG', category: 'aboutness', entityToSelect: 'sdgs', icon: 'mdi-sprout-outline',
        extractFn: (t) => list(t.sustainable_development_goals),
    },

    // design
    'study_designs[].id': {
        displayName: 'study design', category: 'design', entityToSelect: 'study-designs',
        popular: ['filter', 'group_by'],
        extractFn: (t) => list(t.study_designs).filter((d) => d?.display_name),
    },
    // Phase and masking are numbers 0-4 (contract v2, no vocabulary): a closed list of
    // values named here, as publication_date_precision names its values.
    phases: {
        displayName: 'phase', category: 'design', ...numberChoices(PHASE_NAMES),
        icon: 'mdi-stairs', popular: ['filter', 'group_by'], extractFn: (t) => phasesLabel(t.phases),
    },
    masking: {
        displayName: 'masking', category: 'design', ...numberChoices(MASKING_NAMES), displayNullAs: 'Level not stated',
        icon: 'mdi-eye-off-outline', extractFn: (t) => maskingLabel(t),
    },
    is_masked: { displayName: 'masked', category: 'design', icon: 'mdi-eye-off-outline' },
    'status.id': {
        category: 'design', entityToSelect: 'trial-statuses', displayNullAs: 'Unknown',
        icon: 'mdi-progress-check', popular: ['filter', 'group_by'],
        // Null status: the registry's last known one, marked, as the list line and Details show it.
        extractFn: (t) => t.status?.display_name
            ?? (t.last_known_status?.display_name ? `${t.last_known_status.display_name} (last known)` : null),
    },
    'last_known_status.id': {
        category: 'design', entityToSelect: 'trial-statuses',
        icon: 'mdi-progress-question', extractFn: (t) => t.last_known_status?.display_name ?? null,
    },
    'interventions[].type.id': {
        displayName: 'intervention type', category: 'design', entityToSelect: 'intervention-types',
        // "Other" is a type the registry states; a trial with no stated type is null (contract v3).
        icon: 'mdi-pill', popular: ['filter', 'group_by'], displayNullAs: 'Not stated',
        extractFn: (t) => uniq(list(t.interventions).map((i) => i?.type?.display_name)),
    },
    registrations_count: { category: 'ids', icon: 'mdi-counter' },
    // The sponsor's protocol number, grant numbers and the like, as the registry prints them.
    secondary_ids: { displayName: 'other identifier', category: 'ids', icon: 'mdi-identifier', extractFn: (t) => list(t.secondary_ids) },

    // what it studies
    conditions: {
        displayName: 'condition', category: 'aboutness',
        icon: 'mdi-stethoscope', extractFn: (t) => list(t.conditions),
    },
    interventions: {
        displayName: 'intervention', category: 'aboutness',
        icon: 'mdi-pill', extractFn: (t) => list(t.interventions).map((i) => i?.display_name).filter(Boolean),
    },
    primary_outcomes: {
        displayName: 'primary outcome', category: 'aboutness',
        icon: 'mdi-target', extractFn: (t) => list(t.primary_outcomes).map((o) => o?.measure).filter(Boolean),
    },
    secondary_outcomes: {
        displayName: 'secondary outcome', category: 'aboutness',
        icon: 'mdi-target', extractFn: (t) => list(t.secondary_outcomes).map((o) => o?.measure).filter(Boolean),
    },
    other_outcomes: {
        displayName: 'other outcome', category: 'aboutness',
        icon: 'mdi-target', extractFn: (t) => list(t.other_outcomes).map((o) => o?.measure).filter(Boolean),
    },
    'conditions_mesh[].descriptor_ui': {
        displayName: 'condition MeSH term', category: 'aboutness', icon: 'mdi-stethoscope',
        extractFn: (t) => uniq(list(t.conditions_mesh).map((m) => m?.descriptor_name)),
    },
    'mesh[].descriptor_ui': {
        displayName: 'MeSH term', category: 'aboutness', icon: 'mdi-tag-outline',
        extractFn: (t) => uniq(list(t.mesh).map((m) => m?.descriptor_name)),
    },

    // sponsors, funders and grants
    'sponsors[].institution.id': {
        ...exactInstitution('sponsor'), category: 'sponsor', entityToSelect: 'institutions',
        isManyOptions: true, extractFn: sponsorItems,
    },
    'sponsors[].institution.type': {
        displayName: 'sponsor type', category: 'sponsor', entityToSelect: 'institution-types',
    },
    'sponsors[].institution.country_code': {
        displayName: 'sponsor country', category: 'sponsor', entityToSelect: 'countries', isCountry: true, icon: 'mdi-earth',
    },
    'sponsors[].institution.lineage': {
        displayName: 'sponsor', category: 'sponsor', entityToSelect: 'institutions', isManyOptions: true,
    },
    'sponsors[].institution.ror': { displayName: 'sponsor ROR', category: 'sponsor' },
    // Alone it says only that some sponsor is the lead; the lead_sponsor filters ask the real question.
    'sponsors[].is_lead': { skip: true },
    'funders[].ror': { displayName: 'funder ROR', category: 'sponsor' },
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
    // The same filter as the alias author.id (VIRTUAL_FACETS), which the GUI offers.
    'investigators[].author.id': { skip: true },
    'investigators[].author.orcid': { skip: true }, // alias author.orcid

    'investigators[].contributor_roles[].id': {
        displayName: 'investigator role', category: 'investigator', entityToSelect: 'contributor-roles', icon: 'mdi-account-cog-outline',
    },
    'investigators[].institutions[].id': {
        ...exactInstitution('investigator institution'), category: 'investigator', entityToSelect: 'institutions', isManyOptions: true,
    },
    'investigators[].institutions[].lineage': {
        displayName: 'investigator institution', category: 'investigator', entityToSelect: 'institutions', isManyOptions: true,
    },
    'investigators[].institutions[].type': {
        displayName: 'investigator institution type', category: 'investigator', entityToSelect: 'institution-types',
    },
    'investigators[].institutions[].country_code': {
        displayName: 'investigator institution country', category: 'investigator', entityToSelect: 'countries', isCountry: true,
    },
    'investigators[].institutions[].ror': { displayName: 'investigator institution ROR', category: 'investigator' },
    'investigators[].countries': {
        displayName: 'investigator country', category: 'investigator', entityToSelect: 'countries', isCountry: true,
    },

    // places
    sites_count: { category: 'geo', icon: 'mdi-map-marker-multiple-outline', popular: ['sort'] },
    investigators_count: { category: 'investigator' },
    primary_outcomes_count: { category: 'design' },
    secondary_outcomes_count: { category: 'design' },
    other_outcomes_count: { category: 'design' },
    'sites[].institution.id': {
        ...exactInstitution('site'), category: 'geo', entityToSelect: 'institutions', icon: 'mdi-hospital-building', isManyOptions: true,
    },
    'sites[].institution.lineage': {
        displayName: 'site', category: 'geo', entityToSelect: 'institutions', isManyOptions: true,
    },
    'sites[].institution.type': { displayName: 'site type', category: 'geo', entityToSelect: 'institution-types' },
    'sites[].institution.country_code': { skip: true }, // the same as sites[].country_code
    'sites[].institution.ror': { displayName: 'site ROR', category: 'geo' },
    'sites[].country_code': {
        displayName: 'site country', category: 'geo', entityToSelect: 'countries', isCountry: true, icon: 'mdi-earth',
    },
    countries: {
        displayName: 'country', category: 'geo', entityToSelect: 'countries', isCountry: true, icon: 'mdi-earth',
        popular: ['filter', 'group_by'], extractFn: (t) => countryItems(t.countries),
    },
    countries_distinct_count: { displayName: 'countries count', category: 'geo', icon: 'mdi-earth' },
    'institutions[].id': {
        ...exactInstitution('institution'), category: 'institution', entityToSelect: 'institutions',
        isManyOptions: true,
        extractFn: (t) => list(t.institutions).filter((i) => i?.id),
    },
    'institutions[].lineage': {
        displayName: 'institution', category: 'institution', entityToSelect: 'institutions', isManyOptions: true,
    },
    'institutions[].type': { displayName: 'institution type (any role)', category: 'institution', entityToSelect: 'institution-types' },
    'institutions[].country_code': {
        displayName: 'institution country (any role)', category: 'institution', entityToSelect: 'countries', isCountry: true,
    },
    'institutions[].ror': { displayName: 'institution ROR (any role)', category: 'institution' },
    institutions_distinct_count: { displayName: 'institutions count', category: 'institution' },

    // dates: the year filters; the dates themselves sort and show
    registration_year: { category: 'dates', isDate: true, popular: ['filter', 'sort'] },
    registration_date: { category: 'dates', isDate: true },
    start_year: { category: 'dates', isDate: true, popular: ['filter', 'sort', 'group_by'] },
    start_date: { category: 'dates', isDate: true },
    start_date_is_estimated: { category: 'dates' },
    primary_completion_year: { category: 'dates', isDate: true },
    primary_completion_date: { category: 'dates', isDate: true },
    primary_completion_date_is_estimated: { category: 'dates' },
    completion_year: { category: 'dates', isDate: true },
    completion_date: { category: 'dates', isDate: true },
    completion_date_is_estimated: { category: 'dates' },
    results_posted_year: { category: 'dates', isDate: true },
    results_posted_date: { category: 'dates', isDate: true },
    status_verified_date: { category: 'dates', isDate: true },
    created_date: { category: 'dates', isDate: true },
    updated_date: { category: 'dates', isDate: true },

    // size and who can join
    enrollment: { icon: 'mdi-account-group-outline', popular: ['sort'] },
    'eligibility.accepts_female': { displayName: 'accepts women', category: 'eligibility' },
    'eligibility.accepts_male': { displayName: 'accepts men', category: 'eligibility' },
    'eligibility.accepts_healthy_volunteers': { displayName: 'accepts healthy volunteers', category: 'eligibility' },
    'eligibility.accepts_children': { displayName: 'accepts children (under 18)', category: 'eligibility', popular: ['filter'] },
    'eligibility.accepts_adults': { displayName: 'accepts adults (18-64)', category: 'eligibility' },
    'eligibility.accepts_older_adults': { displayName: 'accepts older adults (65+)', category: 'eligibility' },
    'eligibility.minimum_age_years': { displayName: 'minimum age (years)', category: 'eligibility' },
    'eligibility.maximum_age_years': { displayName: 'maximum age (years)', category: 'eligibility' },

    // links to works
    // Labeled here, not injected as for other entities: the label catalog has no trials before launch.
    cited_by_count: {
        displayName: 'citation count', category: 'citation', icon: 'mdi-format-quote-close', popular: ['column', 'sort'],
        isDisplayedAsCount: true,
    },
    results_works_count: { category: 'citation', icon: 'mdi-file-check-outline', popular: ['sort'] },
    results_works: {
        displayName: 'results work', category: 'citation', entityToSelect: 'works', isManyOptions: true,
        extractFn: (t) => workIds(t.results_works),
    },
    referenced_works_count: { displayName: 'reference count', category: 'citation' },
    referenced_works: {
        displayName: 'cites', category: 'citation', entityToSelect: 'works', isManyOptions: true,
        extractFn: (t) => workIds(t.referenced_works),
    },

    // filters on the primary registration repeat the trial's own
    'primary_registration.registration_number': { skip: true },
    'primary_registration.doi': { skip: true },
    'registrations[].registration_number': {
        displayName: 'any registration number', category: 'ids',
        extractFn: (t) => list(t.registrations).map((r) => r?.registration_number).filter(Boolean),
    },
    'registrations[].doi': { displayName: 'any registration DOI', category: 'ids' },
    'registrations[].source.id': {
        displayName: 'registry', category: 'ids', entityToSelect: 'sources', icon: 'mdi-database-outline',
        extractFn: (t) => list(t.registrations).map((r) => r?.source).filter((src) => src?.display_name),
    },
    'registrations[].license': {
        displayName: 'registration license', category: 'ids', isStringOnly: true, icon: 'mdi-scale-balance',
        valueDisplayNames: { 'cc-by': 'CC BY' }, displayNullAs: 'None stated',
    },
    'registrations[].status.id': {
        displayName: 'status in any registry', category: 'design', entityToSelect: 'trial-statuses', icon: 'mdi-progress-check',
    },
};

// Registry numbers filter as ids.<registry>; the contract writes the key once. Only the registries OpenAlex holds
// records from: the API refuses ids.<registry> for the others (EudraCT, CTIS, ChiCTR ...; oxjob #3255, 21 Dec 2026),
// whose numbers a trial's records list in secondary_ids. Add a registry here when it starts serving.
const REGISTRY_LABELS = {
    nct: 'NCT number', isrctn: 'ISRCTN',
    drks: 'DRKS number', eclaire: 'ECLAIRE number', humres: 'HumRes number', renis: 'RENIS number',
    healthcanada: 'Health Canada number', tfda: 'Taiwan FDA number',
};

// Filters the API serves that aren't fields (the contract's `virtual` list): labels for
// the boolean ones. Date ranges (from_/to_) aren't facets; the year ranges cover them.
const VIRTUAL_FACETS = {
    has_posted_results: { displayName: 'has posted results', category: 'citation', icon: 'mdi-file-check-outline', popular: ['filter'] },
    has_doi: { displayName: 'has DOI', category: 'ids', icon: 'mdi-identifier' },
    // The sponsor marked is_lead (no lead_sponsor field, as works have no first-author field).
    'lead_sponsor.lineage': {
        displayName: 'lead sponsor', category: 'sponsor', type: 'selectEntity', entityToSelect: 'institutions',
        isManyOptions: true, popular: ['filter', 'group_by'],
    },
    'lead_sponsor.id': {
        ...exactInstitution('lead sponsor'), category: 'sponsor', type: 'selectEntity', entityToSelect: 'institutions',
        isManyOptions: true,
        extractFn: (t) => { const o = orgItem(leadSponsor(t)); return o ? [o] : []; },
    },
    'lead_sponsor.type': {
        displayName: 'lead sponsor type', category: 'sponsor', type: 'selectEntity', entityToSelect: 'institution-types',
        popular: ['filter', 'group_by'], extractFn: (t) => leadSponsor(t)?.institution?.type ?? null,
    },
    // The trials an author is an investigator on: the author pages' Trials list (as works' author.id).
    'author.id': {
        displayName: 'investigator', category: 'investigator', type: 'selectEntity', entityToSelect: 'authors',
        isManyOptions: true, popular: ['filter'],
        extractFn: (t) => list(t.investigators).map(investigatorItem).filter(Boolean),
    },
    'author.orcid': { displayName: 'investigator ORCID', category: 'investigator', type: 'search' },
};

// Search filters (SCHEMA § 10), beside the box's own `search=`.
export const SEARCH_FACETS = [
    { key: 'display_name.search', displayName: 'title search' },
    { key: 'conditions.search', displayName: 'conditions search' },
    { key: 'interventions.search', displayName: 'interventions search' },
    { key: 'outcomes.search', displayName: 'outcomes search' },
];

// Facet keys drop the list markers: `sponsors[].institution.id` filters as `sponsors.institution.id`.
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

// How a text field shows in a table cell. The table reads the cell off the facet's type and has
// none for 'search' (the type of every text field here): without one, a field is missing from the
// column list and a default column vanishes under its raw key.
function textColumnRender(field) {
    if (field.path === 'id') return { kind: 'stringList', bareId: true };
    if (isDatePath(field.path)) return { kind: 'date' };
    return { kind: field.path.includes('[]') || field.type.startsWith('list') ? 'stringList' : 'text' };
}

function derivedActions(field) {
    const actions = [];
    if (field.filter && !isDatePath(field.path)) actions.push('filter');
    if (field.sort) actions.push('sort');
    if (field.group_by) actions.push('group_by');
    return actions;
}

// The column reader for a field with no reader of its own: country names for country
// codes, the names of a vocabulary's values, the linked object (id and name) for an
// entity id, none for a lineage or an id with nothing to link, else the plain value.
function defaultReader(path, override) {
    if (/\.lineage$/.test(path)) return undefined;
    if (override.isCountry) {
        const read = pathReader(path);
        return (t) => { const v = read(t); return countryItems(Array.isArray(v) ? v : [v]); };
    }
    if (/\.id$/.test(path)) {
        // An id with no entity to show (no entityToSelect) makes no column.
        if (!override.entityToSelect) return undefined;
        const read = pathReader(path.slice(0, -3));
        const objects = (t) => { const v = read(t); return (Array.isArray(v) ? v : [v]).filter((o) => o?.id); };
        // A trial vocabulary (phase, status, intervention type): its names; else the linked objects.
        if (VOCABULARIES[override.entityToSelect]) return (t) => objects(t).map((o) => o.display_name).filter(Boolean);
        return objects;
    }
    return pathReader(path);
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
        const override = FACET_OVERRIDES[field.path];
        if (override?.skip) continue;
        // Fields no step has filled yet (the registry record's full text): no facet until they fill.
        if (field.fills === 'later') continue;
        if (field.path === 'ids.<registry>') {
            for (const [reg, label] of Object.entries(REGISTRY_LABELS)) {
                out.push({
                    key: `ids.${reg}`, entityToFilter: TRIALS, displayName: label, type: 'search',
                    category: 'ids', actions: ['filter'], actionsPopular: [], icon: 'mdi-identifier',
                    extractFn: (t) => t.ids?.[reg] ?? null,
                });
            }
            continue;
        }
        const offered = field.filter || field.sort || field.group_by;
        if (!offered && !override) continue;
        const { popular, ...rest } = override || {};
        const actions = [...(rest.actions ?? derivedActions(field))];
        const extractFn = rest.extractFn ?? (offered ? defaultReader(field.path, rest) : undefined);
        if (extractFn && !actions.includes('column')) actions.push('column');
        const category = rest.category ?? 'other';
        const type = rest.type ?? derivedType(field, rest);
        // A trial vocabulary's values, searched locally when typing in its filter.
        const localOptions = VOCABULARIES[rest.entityToSelect];
        out.push({
            key: facetKey(field.path),
            entityToFilter: TRIALS,
            type,
            icon: DEFAULT_ICONS[category],
            displayName: humanize(field.path),
            ...rest,
            category,
            actions,
            actionsPopular: (popular || []).filter((a) => actions.includes(a)),
            extractFn,
            // The title column links to the trial itself (isIdentityColumn), so it keeps its own cell.
            ...(type === 'search' && extractFn && !rest.isIdentityColumn
                ? { column: { render: textColumnRender(field), ...rest.column } } : {}),
            ...(localOptions ? { localOptions } : {}),
        });
    }
    for (const v of VIRTUAL_FIELDS) {
        const label = VIRTUAL_FACETS[v.name];
        if (!label || v.fills === 'later') continue;
        const { popular, ...rest } = label;
        const actions = v.kind.filter((k) => k === 'filter' || k === 'group_by');
        if (rest.extractFn) actions.push('column');
        out.push({
            key: v.name, entityToFilter: TRIALS, type: 'boolean', icon: DEFAULT_ICONS[rest.category], ...rest, actions,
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

// One row per trial on a work page: its registry number, linked when OpenAlex holds the
// trial. The works field lists each trial once and says whether the work reports its
// results (contract v3); those trials come first, marked, since a review can cite hundreds.
export function workTrialItems(work) {
    const rows = list(work?.clinical_trials).map((link) => {
        const number = list(link?.registration_numbers)[0] || openalexId.toDisplayFormat(link?.id, 'short') || link?.id;
        return number && { reports: link.reports_results === true, item: { id: link.id || null, display_name: number } };
    }).filter(Boolean);
    return [
        ...rows.filter((r) => r.reports).map((r) => ({ ...r.item, datumNote: 'results in this work' })),
        ...rows.filter((r) => !r.reports).map((r) => r.item),
    ];
}

/** The works filters and rows for a work's links to trials, behind the trials flag. */
export function worksClinicalTrialFacetConfigs() {
    // linkedEntity: facetConfigs drops these while trials are hidden.
    const base = { entityToFilter: 'works', linkedEntity: TRIALS, category: 'citation', actionsPopular: [] };
    return [
        {
            ...base, key: 'clinical_trials.id', displayName: 'clinical trial', type: 'selectEntity',
            entityToSelect: TRIALS, isManyOptions: true, actions: ['filter', 'group_by', 'column'],
            icon: 'mdi-clipboard-pulse-outline', extractFn: workTrialItems,
            // The table shows registry numbers, so the CSV does too (a work carries no trial names).
            column: { export: { path: 'clinical_trials.registration_numbers' } },
        },
        {
            // False means some trial the work cites whose results it doesn't report: a paper can
            // report one trial and cite others, so it matches both, and "NOT reports..." would be
            // wrong. For the same reason there's no group-by here, though the API has one: the yes/no
            // donut would show a share of neither the works nor the trials.
            ...base, key: 'clinical_trials.reports_results', displayName: "Reports a trial's results", displayNameVerbatim: true,
            valueDisplayNames: { true: "Reports a trial's results", false: 'Cites a trial without reporting its results' },
            type: 'boolean', actions: ['filter'], icon: 'mdi-file-check-outline',
        },
        {
            ...base, key: 'clinical_trials.registration_numbers', displayName: 'clinical trial registration number',
            type: 'search', category: 'ids', actions: ['filter'], icon: 'mdi-identifier',
        },
        {
            ...base, key: 'cited_by_clinical_trial_count', displayName: 'cited by clinical trials count', type: 'range',
            actions: ['filter', 'sort', 'column'], icon: 'mdi-clipboard-pulse-outline',
            isDisplayedAsCount: true, extractFn: (w) => w.cited_by_clinical_trial_count ?? null,
        },
    ];
}

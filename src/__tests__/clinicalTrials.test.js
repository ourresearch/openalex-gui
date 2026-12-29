// Clinical trials in the app (oxjob #3263): facets built from the schema contract, the
// feature flag that hides the entity until launch, ids and record routes.
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { CONTRACT_FIELDS, VIRTUAL_FIELDS } from "@/clinicalTrials/contractFields";
import { facetValueOwnName } from "@/facetConfigUtils";
import {
    SEARCH_FACETS, FACET_OVERRIDES, clinicalTrialFacetConfigs, facetKey, workTrialItems, orgItem, investigatorItem,
    sponsorItems,
} from "@/clinicalTrials/facets";
import { createDisplayFilter, createSimpleFilter, filtersAsUrlStr } from "@/filterConfigs";
import { getColumnExportSpec, isColumnEligible, resolveColumn } from "@/components/Results/Table/columnConfig";
import { buildCell, cellToText } from "@/components/Results/Table/cellFormat";
import { facetConfigs, facetCategories } from "@/facetConfigs";
import { facetsByCategory, getFacetConfig } from "@/facetConfigUtils";
import { getEntityConfig, getEntityConfigs, getEntitiesForBrowser, isEntityTypeVisible } from "@/entityConfigs";
import { setFeatureFlagSource, CLINICAL_TRIALS_FLAG } from "@/featureFlags";
import * as openalexId from "@/openalexId";
import {
    RECORD_TYPE_NAMES, parseRecordPath, canonicalRecordId, pathFromApiId, isUnderRecordPrefix, worksListPlan,
} from "@/ssr/recordRoutes";

const T = "clinical-trials";

// A made-up trial in the contract's shape, v2 (the golden files are #3244's, outside this repo).
const trial = {
    id: "https://openalex.org/R123",
    registration_number: "NCT00000001",
    display_name: "A trial of something",
    scientific_title: "A randomised trial of something against nothing",
    acronym: "SOMETHING",
    study_designs: [{ id: "https://openalex.org/study-designs/randomized-controlled-trial", display_name: "Randomized Controlled Trial" }],
    phases: [2, 3],
    masking: 2,
    is_masked: true,
    status: null,
    last_known_status: { id: "https://openalex.org/trial-statuses/recruiting", display_name: "Recruiting" },
    start_year: 2020,
    enrollment: 120,
    conditions: ["Asthma"],
    interventions: [{ display_name: "Drug A", type: { id: "https://openalex.org/intervention-types/drug", display_name: "Drug" }, other_names: [] },
        { display_name: "Placebo", type: { id: "https://openalex.org/intervention-types/drug", display_name: "Drug" }, other_names: [] }],
    sponsors: [
        { institution: { id: null, display_name: "Some Hospital", type: "healthcare" }, raw_institution_name: "Some Hospital", is_lead: true },
        { institution: { id: "https://openalex.org/I1", display_name: "University One" }, raw_institution_name: "Univ. One", is_lead: false },
    ],
    secondary_ids: ["PROTO-1"],
    investigators: [{
        author: { id: null, display_name: "Ann Example" }, raw_author_name: "Ann Example, MD",
        contributor_roles: [{ id: "https://openalex.org/contributor-roles/principal-investigator", display_name: "Principal investigator" }],
        institutions: [], countries: [], raw_affiliation_strings: [], affiliations: [],
    }],
    countries: ["GB", "US"],
    sites: [{ institution: { id: null, display_name: "Site A", country_code: "GB" }, raw_institution_name: "Site A", city: "Oxford", country_code: "GB" }],
    mesh: [{ descriptor_ui: "D001249", descriptor_name: "Asthma" }],
    registrations: [{ id: "nct:NCT00000001", registration_number: "NCT00000001" }],
    results_works: ["https://openalex.org/W1"],
    funders: [], awards: [],
};

// What the search page's type menu offers (EntityTypeSelector.vue).
const typeMenu = () => getEntityConfigs().filter((c) => c.hasSerp && isEntityTypeVisible(c)).map((c) => c.name);
const withFlag = (on) => setFeatureFlagSource(() => ({ [CLINICAL_TRIALS_FLAG]: on }));
afterEach(() => withFlag(false));

describe("trial facets come from the schema contract", () => {
    beforeEach(() => withFlag(true));
    const paths = new Set(CONTRACT_FIELDS.map((f) => f.path));
    const facets = clinicalTrialFacetConfigs();

    it("every override names a field the contract still has", () => {
        const orphans = Object.keys(FACET_OVERRIDES).filter((p) => !paths.has(p));
        expect(orphans, "overrides whose field left the contract: rerun the generator and drop them").toEqual([]);
    });

    it("every field the API can filter, sort or group by has a facet (or is skipped on purpose)", () => {
        const keys = new Set(facetConfigs(T).map((c) => c.key));
        for (const f of CONTRACT_FIELDS) {
            if (!(f.filter || f.sort || f.group_by) || f.fills === "later") continue;
            if (FACET_OVERRIDES[f.path]?.skip || f.path === "ids.<registry>") continue;
            expect(keys.has(facetKey(f.path)), `no facet for ${f.path}`).toBe(true);
        }
        expect(keys.has("ids.nct")).toBe(true);
        expect(keys.has("cited_by_count")).toBe(true); // injected for every entity
        expect(keys.has("works_count")).toBe(false); // trials have no works_count
    });

    it("search and virtual filters are ones the contract serves", () => {
        const virtual = new Set(VIRTUAL_FIELDS.map((v) => v.name));
        const fieldSearches = new Set(CONTRACT_FIELDS.filter((f) => f.search).map((f) => `${facetKey(f.path)}.search`));
        for (const { key } of SEARCH_FACETS) {
            expect(virtual.has(key) || fieldSearches.has(key), `search filter ${key} not in the contract`).toBe(true);
        }
        const keys = new Set(facetConfigs(T).map((c) => c.key));
        expect(keys.has("has_posted_results")).toBe(true);
        expect(keys.has("eligibility.accepts_children")).toBe(true);
        // exact dates sort and show; the year ranges filter
        expect(getFacetConfig(T, "start_date").actions).not.toContain("filter");
        expect(getFacetConfig(T, "start_year").actions).toContain("filter");
    });

    it("facets have a label, a known category and unique keys", () => {
        const categories = new Set(facetCategories[T]);
        const seen = new Set();
        for (const c of facetConfigs(T)) {
            expect(c.displayName, c.key).toBeTruthy();
            expect(c.displayName, `${c.key}: a raw key`).not.toMatch(/_/);
            expect(categories.has(c.category), `${c.key}: category ${c.category}`).toBe(true);
            expect(seen.has(c.key), `duplicate ${c.key}`).toBe(false);
            seen.add(c.key);
        }
        expect(facets.length).toBeGreaterThan(50);
    });

    it("page rows, group-bys and columns all have facets that can do the job", () => {
        const cfg = getEntityConfig(T);
        for (const key of cfg.rowsToShowOnEntityPage.filter(Boolean)) {
            expect(getFacetConfig(T, key)?.extractFn, `row ${key}`).toBeTypeOf("function");
        }
        for (const key of cfg.groupByDefaults) {
            expect(getFacetConfig(T, key)?.actions, `group_by ${key}`).toContain("group_by");
        }
        for (const key of cfg.defaultColumns) {
            expect(resolveColumn(T, key), `column ${key}`).toBeTruthy();
        }
    });

    it("every field that claims a table column has a cell to show it in", () => {
        const claims = clinicalTrialFacetConfigs().filter((c) => c.actions.includes("column"));
        expect(claims.filter((c) => !isColumnEligible(c)).map((c) => c.key)).toEqual([]);
        const cell = (key) => {
            const col = resolveColumn(T, key);
            return cellToText(buildCell(col.extractFn(trial), col.render, col.booleanValues));
        };
        // The table hands the title column the whole record, which its cell links by name.
        expect(buildCell(trial, resolveColumn(T, "display_name").render).items)
            .toEqual([{ text: trial.display_name, entityId: trial.id }]);
        expect(cell("registration_number")).toBe("NCT00000001");
        expect(cell("secondary_ids")).toBe("PROTO-1");
        expect(cell("id")).toBe(trial.id.split("/").pop());
    });

    it("the plain word is the filter with an institution's parts, listed before the exact one", () => {
        const menu = facetsByCategory(T).flatMap((c) => c.filterConfigs.map((f) => f.key));
        for (const [field, word] of [["institutions", "institution"], ["sponsors.institution", "sponsor"],
            ["lead_sponsor", "lead sponsor"], ["sites.institution", "site"], ["investigators.institutions", "investigator institution"]]) {
            const exact = getFacetConfig(T, `${field}.id`);
            expect(getFacetConfig(T, `${field}.lineage`).displayName).toBe(word);
            expect(exact.displayName).toBe(`exact ${word}`);
            expect(menu.indexOf(`${field}.id`)).toBe(menu.indexOf(`${field}.lineage`) + 1);
            // A column and a page row show the institution itself under the plain word.
            expect(exact.displayNameOnEntityPage).toBe(word);
            expect(resolveColumn(T, `${field}.id`).label).toBe(word);
        }
    });

    it("a trial lists its results works, and no protocol works (contract v3)", () => {
        expect([...paths].filter((p) => /protocol/.test(p))).toEqual([]);
        expect(facetConfigs(T).filter((c) => /protocol/.test(c.key))).toEqual([]);
        expect(getFacetConfig(T, "results_works")).toBeTruthy();
    });

    it("rows read a record: phase, masking, sponsors with the lead marked, countries", () => {
        const read = (key) => getFacetConfig(T, key).extractFn(trial);
        expect(read("phases")).toBe("Phase 2/3");
        expect(read("masking")).toBe("Double-blind");
        expect(read("secondary_ids")).toEqual(["PROTO-1"]);
        expect(read("status.id")).toBe("Recruiting (last known)"); // as the list line shows it
        // Vocabulary ids read as names, never raw URLs.
        for (const c of clinicalTrialFacetConfigs().filter((c) => c.localOptions && c.extractFn)) {
            const v = c.extractFn(trial);
            for (const x of Array.isArray(v) ? v : [v]) expect(String(x ?? ""), c.key).not.toMatch(/^https?:/);
        }
        expect(read("sponsors.institution.id")).toEqual([
            { id: null, display_name: "Some Hospital", datumNote: "lead" },
            { id: "https://openalex.org/I1", display_name: "University One" },
        ]);
        expect(read("lead_sponsor.id")).toEqual([{ id: null, display_name: "Some Hospital" }]);
        expect(read("lead_sponsor.type")).toBe("healthcare");
        expect(read("author.id")).toEqual([expect.objectContaining({ id: null, display_name: "Ann Example, MD" })]);
        expect(read("interventions.type.id")).toEqual(["Drug"]);
        expect(read("countries").map((c) => c.id)).toEqual(["https://openalex.org/countries/GB", "https://openalex.org/countries/US"]);
        expect(read("start_year")).toBe(2020);
        expect(read("ids.nct")).toBe(null);
        for (const c of facetConfigs(T)) if (c.extractFn) expect(() => c.extractFn({}), c.key).not.toThrow();
    });

    it("topics, keywords and SDGs read as on works; the full text, which nothing fills yet, has no facet", () => {
        const topic = (n) => ({ id: `https://openalex.org/T${n}`, display_name: `Topic ${n}`, score: 0.9,
            subfield: { id: "https://openalex.org/subfields/2704", display_name: "Biochemistry (medical)" },
            field: { id: "https://openalex.org/fields/27", display_name: "Medicine" },
            domain: { id: "https://openalex.org/domains/4", display_name: "Health Sciences" } });
        const scored = { primary_topic: topic(1), topics: [topic(1), topic(2)],
            keywords: [{ id: "https://openalex.org/keywords/lutein", display_name: "lutein", score: 0.9 }],
            sustainable_development_goals: [{ id: "https://metadata.un.org/sdg/3", display_name: "Good health and well-being", score: 0.8 }] };
        const names = (key, t) => { const v = getFacetConfig(T, key).extractFn(t); return (Array.isArray(v) ? v : [v]).map((x) => x.display_name); };
        expect(names("primary_topic.id", scored)).toEqual(["Topic 1"]);
        expect(names("primary_topic.subfield.id", scored)).toEqual(["Biochemistry (medical)"]);
        expect(names("primary_topic.field.id", scored)).toEqual(["Medicine"]);
        expect(names("primary_topic.domain.id", scored)).toEqual(["Health Sciences"]);
        expect(names("topics.id", scored)).toEqual(["Topic 1", "Topic 2"]);
        expect(names("keywords.id", scored)).toEqual(["lutein"]);
        expect(names("sustainable_development_goals.id", scored)).toEqual(["Good health and well-being"]);
        // a trial too short to classify: null and empty lists, so no rows
        const none = { primary_topic: null, topics: [], keywords: [], sustainable_development_goals: [] };
        for (const key of ["primary_topic.id", "primary_topic.field.id", "topics.id", "keywords.id", "sustainable_development_goals.id"]) {
            expect(getFacetConfig(T, key).extractFn(none), key).toEqual([]);
        }
        expect(facetConfigs(T).filter((c) => c.key.startsWith("has_content"))).toEqual([]);
    });

    it("the lead is marked only when the registry names one among several sponsors (v2.1)", () => {
        const s = (is_lead, name) => ({ institution: { id: null, display_name: name }, raw_institution_name: name, is_lead });
        expect(sponsorItems({ sponsors: [s(null, "A"), s(null, "B")] })).toEqual([
            { id: null, display_name: "A" }, { id: null, display_name: "B" },
        ]);
        expect(sponsorItems({ sponsors: [s(true, "Sole")] })).toEqual([{ id: null, display_name: "Sole" }]);
        // the lead first, whatever the order; an empty entry doesn't count as another sponsor
        expect(sponsorItems({ sponsors: [s(false, "B"), s(true, "A")] }).map((x) => x.display_name)).toEqual(["A", "B"]);
        expect(sponsorItems({ sponsors: [s(true, "A"), { institution: null, raw_institution_name: null }] }))
            .toEqual([{ id: null, display_name: "A" }]);
        expect(getFacetConfig(T, "lead_sponsor.id").extractFn({ sponsors: [s(null, "A"), s(null, "B")] })).toEqual([]);
    });

    it("phase and masking are numbers, filtered and grouped by their names", () => {
        for (const [key, value, name] of [["phases", "3", "Phase 3"], ["phases", "0", "Phase 0"], ["masking", "2", "Double-blind"], ["masking", "0", "Open label"]]) {
            const f = createDisplayFilter(T, key, value, false, value);
            expect(f.asStr, key).toBe(`${key}:${value}`);
            expect(f.displayValue, key).toBe(name);
        }
        expect(getFacetConfig(T, "phases").localOptions.map((o) => o.display_name))
            .toEqual(["Phase 0", "Phase 1", "Phase 2", "Phase 3", "Phase 4"]);
        expect(getFacetConfig(T, "is_masked").type).toBe("boolean");
    });

    it("an unmatched organization or investigator keeps the printed name", () => {
        expect(orgItem({ institution: { id: null, display_name: "x" }, raw_institution_name: "Printed" }))
            .toEqual({ id: null, display_name: "Printed" });
        expect(investigatorItem(trial.investigators[0])).toMatchObject({ id: null, display_name: "Ann Example, MD" });
    });
});

describe("trials are public since Launch A; the works side waits for Launch B", () => {
    it("flag off: trials show everywhere, but works have no trial filters or row yet", () => {
        withFlag(false);
        expect(isEntityTypeVisible(T)).toBe(true);
        expect(typeMenu()).toContain(T);
        expect(getEntitiesForBrowser().map((c) => c.name)).toContain(T);
        expect(facetConfigs(T).length).toBeGreaterThan(0);
        expect(getFacetConfig("works", "clinical_trials.id")).toBeFalsy();
        const worksSide = (c) => c.key.startsWith("clinical_trials") || c.key.includes("clinical_trial");
        expect(facetConfigs("works").some(worksSide)).toBe(false);
        expect(facetConfigs().filter((c) => c.entityToFilter === "works").some(worksSide)).toBe(false);
    });

    it("blocked storage reads as flag off instead of throwing", () => {
        setFeatureFlagSource(() => { throw new Error("store not ready"); });
        const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
        Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("SecurityError"); } });
        try {
            expect(isEntityTypeVisible(T)).toBe(true);
            expect(facetConfigs("works").some((c) => c.key.startsWith("clinical_trials"))).toBe(false);
            expect(facetConfigs("works").length).toBeGreaterThan(0);
        } finally {
            if (desc) Object.defineProperty(globalThis, "localStorage", desc);
            else delete globalThis.localStorage;
        }
    });

    it("flag on: works gain their trial filters and row", () => {
        withFlag(true);
        expect(isEntityTypeVisible(T)).toBe(true);
        expect(typeMenu()).toContain(T);
        expect(getFacetConfig("works", "clinical_trials.id")?.extractFn).toBeTypeOf("function");
    });

    it("launched entities are never hidden by a flag", () => {
        withFlag(false);
        expect(isEntityTypeVisible("works")).toBe(true);
        expect(typeMenu()).toContain("awards");
    });
});

describe("a work's links to trials", () => {
    const lecanemab = { clinical_trials: [ // one paper: reports one trial, cites others
        { id: "https://openalex.org/R1", registration_numbers: ["NCT01767311"], reports_results: false },
        { id: "https://openalex.org/R2", registration_numbers: ["NCT03887455", "2018-004739-58"], reports_results: true },
        { id: "https://openalex.org/R3", registration_numbers: [], reports_results: false },
        { id: null, registration_numbers: ["ACTRN12620000445976"], reports_results: false },
        { id: null, registration_numbers: [], reports_results: false },
    ] };

    it("lists each trial once, the one whose results the work reports first and marked", () => {
        expect(workTrialItems(lecanemab)).toEqual([
            { id: "https://openalex.org/R2", display_name: "NCT03887455", datumNote: "results in this work" },
            { id: "https://openalex.org/R1", display_name: "NCT01767311" },
            { id: "https://openalex.org/R3", display_name: "R3" },
            { id: null, display_name: "ACTRN12620000445976" },
        ]);
        expect(workTrialItems({})).toEqual([]);
        expect(workTrialItems({ clinical_trials: null })).toEqual([]);
    });

    it("works filter by yes or no on reporting a trial's results; no trial link types", () => {
        withFlag(true);
        const keys = facetConfigs("works").map((c) => c.key).filter((k) => k.includes("clinical_trial"));
        expect(keys.sort()).toEqual([
            "cited_by_clinical_trial_count", "clinical_trials.id", "clinical_trials.registration_numbers", "clinical_trials.reports_results",
        ]);
        const facet = getFacetConfig("works", "clinical_trials.reports_results");
        expect(facet).toMatchObject({ type: "boolean", displayName: "Reports a trial's results", displayNameVerbatim: true });
        expect(facet.actions).toEqual(["filter"]);
        // false matches a paper that reports one trial and cites another, so it never reads "NOT reports"
        expect(facetValueOwnName(facet, false)).toBe("Cites a trial without reporting its results");
        expect(facetValueOwnName(getFacetConfig("works", "has_abstract"), false)).toBe(null); // others keep "NOT"
        for (const value of [true, false]) {
            expect(filtersAsUrlStr([createSimpleFilter("works", facet.key, value)])).toBe(`clinical_trials.reports_results:${value}`);
        }
        expect(getColumnExportSpec("works", "clinical_trials.id").path).toBe("clinical_trials.registration_numbers");
    });
});

describe("R ids and record routes", () => {
    it("parses R ids as clinical trials", () => {
        expect(openalexId.parseId("https://openalex.org/R1000000002")).toMatchObject({
            entityType: T, shortId: "r1000000002", isNative: true,
        });
        expect(openalexId.getEntityType("R5")).toBe(T);
    });

    it("trial pages are server-rendered since launch, and links canonicalize", () => {
        expect(RECORD_TYPE_NAMES).toContain(T);
        expect(parseRecordPath("/clinical-trials/R1")?.apiPath).toBe("clinical-trials/R1");
        expect(parseRecordPath("/R1")?.apiPath).toBe("clinical-trials/R1");
        // A registry number isn't a record id: the server sends the SPA shell and the
        // client router looks it up and goes to the R id.
        expect(parseRecordPath("/clinical-trials/NCT01131676")).toBe(null);
        expect(isUnderRecordPrefix("/clinical-trials/NCT01131676")).toBe(true);
        // The page has its own works tab: no server-side "top works" list.
        expect(worksListPlan(T, null)).toBe(null);
        expect(canonicalRecordId(T, "r1000000002")).toBe("R1000000002");
        expect(pathFromApiId("https://openalex.org/R1000000002")).toBe("/clinical-trials/R1000000002");
    });
});

describe("the trial page's facts, timeline and eligibility line", async () => {
    const { trialFacts, trialTimeline, eligibilitySummary, formatTrialDate, trialStatus } = await import("@/clinicalTrials/trialPage");
    const { recordDescription, recordJsonLd, apiUrl } = await import("@/seo/recordHead.mjs");

    it("dates keep the registry's precision", () => {
        expect(formatTrialDate("2020-03-19", "day")).toBe("19 Mar 2020");
        expect(formatTrialDate("2020-03", "month")).toBe("Mar 2020");
        expect(formatTrialDate("2020-03-01", "year")).toBe("2020");
        expect(formatTrialDate(null)).toBe(null);
    });

    it("a status the registry stopped vouching for shows as last known", () => {
        expect(trialStatus(trial)).toEqual({ value: "Recruiting", tone: "unknown", note: "last known" });
        expect(trialStatus({ status: { id: "https://openalex.org/trial-statuses/completed", display_name: "Completed" } }).tone).toBe("done");
        expect(trialStatus({}).value).toBe("Unknown");
    });

    it("facts, timeline and eligibility read the record", () => {
        const t = { ...trial, start_date: "2030-01-01", start_date_precision: "month", start_date_is_estimated: true, registration_date: "2019-05-02" };
        const labels = trialFacts(t).map((f) => f.label);
        expect(labels).toEqual(["Registration", "Status", "Phase", "Design", "Masking", "Enrollment", "Start"]);
        expect(trialFacts(t).find((f) => f.label === "Phase").value).toBe("Phase 2/3");
        expect(trialFacts({ ...t, masking: null, is_masked: true }).find((f) => f.label === "Masking").value).toBe("Blinded");
        expect(trialFacts({ ...t, phases: [0] }).find((f) => f.label === "Phase").value).toBe("Phase 0");
        const tl = trialTimeline(t, "2026-12-10");
        expect(tl.map((r) => r.label)).toEqual(["Registered", "Starts"]);
        expect(tl[1]).toMatchObject({ date: "Jan 2030", estimated: true, future: true });
        expect(eligibilitySummary({ accepts_female: true, accepts_male: true, minimum_age_years: 18, maximum_age_years: null, accepts_healthy_volunteers: false }))
            .toBe("All sexes · Ages 18 and over · No healthy volunteers");
        expect(eligibilitySummary(null)).toBe("");
    });

    it("the head names the trial and its registry number, and links the API's trial path", () => {
        expect(recordDescription(T, { ...trial, status: { display_name: "Completed" } }))
            .toMatch(/^Phase 2\/3 randomized controlled trial \(NCT00000001\); completed; 120 participants; in 2 countries; sponsored by Some Hospital/);
        // an unmatched lead reads as printed, as the Sponsors row shows it
        const printed = { ...trial, sponsors: [{ institution: { id: null, display_name: "x" }, raw_institution_name: "Printed", is_lead: true }] };
        expect(recordDescription(T, printed)).toMatch(/sponsored by Printed/);
        expect(recordJsonLd(T, printed).sponsor.name).toBe("Printed");
        const ld = recordJsonLd(T, trial);
        expect(ld["@type"]).toBe("MedicalTrial");
        expect(ld.phase).toBe("Phase 2/3");
        expect(ld.sponsor.name).toBe("Some Hospital");
        expect(ld.url).toBe("https://openalex.org/clinical-trials/R123");
        expect(apiUrl(trial)).toBe("https://api.openalex.org/clinical-trials/R123");
    });
});

describe("the Works tab before Launch B", () => {
    it("says how many linked works it can't list, never 'no works'", async () => {
        const { unlistedWorksNote } = await import("@/clinicalTrials/trialPage");
        expect(unlistedWorksNote(5, 0)).toBe("5 linked works can't be listed here yet.");
        expect(unlistedWorksNote(79, 43)).toBe("36 more linked works can't be listed here yet.");
        expect(unlistedWorksNote(44, 43)).toBe("1 more linked work can't be listed here yet.");
        expect(unlistedWorksNote(43, 43)).toBe(null);
        expect(unlistedWorksNote(undefined, 0)).toBe(null);
    });
});

describe("trial vocabulary ids shorten like entity ids", () => {
    it("status and intervention-type filters carry their vocabulary for typed search", () => {
        withFlag(true);
        for (const key of ["status.id", "interventions.type.id"]) {
            const opts = getFacetConfig(T, key)?.localOptions;
            expect(opts?.length, key).toBeGreaterThan(2);
            expect(opts.every((o) => o.id.startsWith("https://openalex.org/") && o.display_name), key).toBe(true);
        }
    });

    it("the lists carry ClinicalTrials.gov's values, in its order (contract v3)", () => {
        withFlag(true);
        const pairs = (key) => getFacetConfig(T, key).localOptions.map((o) => [openalexId.getShortId(o.id), o.display_name]);
        expect(pairs("status.id")).toEqual([
            ["not-yet-recruiting", "Not yet recruiting"], ["recruiting", "Recruiting"],
            ["enrolling-by-invitation", "Enrolling by invitation"], ["active-not-recruiting", "Active, not recruiting"],
            ["suspended", "Suspended"], ["terminated", "Terminated"], ["completed", "Completed"], ["withdrawn", "Withdrawn"],
        ]);
        expect(pairs("interventions.type.id")).toEqual([
            ["drug", "Drug"], ["device", "Device"], ["biological", "Biological/Vaccine"], ["procedure", "Procedure/Surgery"],
            ["radiation", "Radiation"], ["behavioral", "Behavioral"], ["genetic", "Genetic"],
            ["dietary-supplement", "Dietary Supplement"], ["combination-product", "Combination Product"],
            ["diagnostic-test", "Diagnostic Test"], ["other", "Other"],
        ]);
    });

    it("a trial with no stated intervention type reads 'Not stated', never 'Other' or 'null'", () => {
        withFlag(true);
        expect(createDisplayFilter(T, "interventions.type.id", "null", false, "null").displayValue).toBe("Not stated");
        // what the basic search box's chip shows (api.getFilterValueDisplayName)
        const named = (key, value) => facetValueOwnName(getFacetConfig(T, key), value);
        expect(named("interventions.type.id", "null")).toBe("Not stated");
        expect(named("status.id", "null")).toBe("Unknown");
        expect(named("phases", "null")).toBe("Not stated");
        expect(named("phases", "3")).toBe("Phase 3");
        expect(named("interventions.type.id", "drug")).toBe(null); // named by its vocabulary
        expect(named("phases", "constructor")).toBe(null);
    });

    it("every registry in the launch has a number filter", () => {
        withFlag(true);
        const labels = {
            nct: "NCT number", isrctn: "ISRCTN", drks: "DRKS number", eclaire: "ECLAIRE number", humres: "HumRes number",
            renis: "RENIS number", healthcanada: "Health Canada number", tfda: "Taiwan FDA number",
        };
        for (const [reg, label] of Object.entries(labels)) {
            const f = getFacetConfig(T, `ids.${reg}`);
            expect(f?.displayName, reg).toBe(label);
            expect(f.actions, reg).toContain("filter");
            expect(f.extractFn({ ids: { [reg]: "X1" } }), reg).toBe("X1");
        }
    });

    it("status and intervention type filter values are short", () => {
        expect(openalexId.getShortId("https://openalex.org/trial-statuses/recruiting")).toBe("recruiting");
        expect(openalexId.getShortId("https://openalex.org/intervention-types/drug")).toBe("drug");
    });
});

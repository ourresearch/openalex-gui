// Clinical trials in the app (oxjob #3263): facets built from the schema contract, the
// feature flag that hides the entity until launch, ids and record routes.
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { CONTRACT_FIELDS, VIRTUAL_FIELDS } from "@/clinicalTrials/contractFields";
import {
    SEARCH_FACETS, FACET_OVERRIDES, clinicalTrialFacetConfigs, facetKey, workTrialItems, orgItem, investigatorItem,
} from "@/clinicalTrials/facets";
import { facetConfigs, facetCategories } from "@/facetConfigs";
import { getFacetConfig } from "@/facetConfigUtils";
import { getEntityConfig, getEntityConfigs, getEntitiesForBrowser, isEntityTypeVisible } from "@/entityConfigs";
import { setFeatureFlagSource, CLINICAL_TRIALS_FLAG } from "@/featureFlags";
import * as openalexId from "@/openalexId";
import {
    RECORD_TYPE_NAMES, parseRecordPath, canonicalRecordId, pathFromApiId, isUnderRecordPrefix, worksListPlan,
} from "@/ssr/recordRoutes";

const T = "clinical-trials";

// A made-up trial in the contract's shape (the golden files are #3244's, outside this repo).
const trial = {
    id: "https://openalex.org/R123",
    registration_number: "NCT00000001",
    display_name: "A trial of something",
    scientific_title: "A randomised trial of something against nothing",
    acronym: "SOMETHING",
    study_designs: [{ id: "https://openalex.org/study-designs/randomized-controlled-trial", display_name: "Randomized Controlled Trial" }],
    phases: [{ id: "https://openalex.org/trial-phases/phase-2", display_name: "Phase 2" },
        { id: "https://openalex.org/trial-phases/phase-3", display_name: "Phase 3" }],
    status: null,
    last_known_status: { id: "https://openalex.org/trial-statuses/recruiting", display_name: "Recruiting" },
    start_year: 2020,
    enrollment: 120,
    conditions: ["Asthma"],
    interventions: [{ display_name: "Drug A", type: { id: "https://openalex.org/intervention-types/drug", display_name: "Drug" }, other_names: [] },
        { display_name: "Placebo", type: { id: "https://openalex.org/intervention-types/drug", display_name: "Drug" }, other_names: [] }],
    lead_sponsor: { institution: { id: null, display_name: "Some Hospital", type: null }, raw_institution_name: "Some Hospital" },
    collaborators: [{ institution: { id: "https://openalex.org/I1", display_name: "University One" }, raw_institution_name: "Univ. One" }],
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
            expect(getFacetConfig(T, key)?.extractFn, `column ${key}`).toBeTypeOf("function");
        }
    });

    it("rows read a record: phases, the raw sponsor, linked collaborators, countries", () => {
        const read = (key) => getFacetConfig(T, key).extractFn(trial);
        expect(read("phases.id")).toEqual(["Phase 2", "Phase 3"]);
        expect(read("status.id")).toBe("Recruiting (last known)"); // as the list line shows it
        // Vocabulary ids read as names, never raw URLs.
        for (const c of clinicalTrialFacetConfigs().filter((c) => c.localOptions && c.extractFn)) {
            const v = c.extractFn(trial);
            for (const x of Array.isArray(v) ? v : [v]) expect(String(x ?? ""), c.key).not.toMatch(/^https?:/);
        }
        expect(read("lead_sponsor.institution.id")).toEqual([{ id: null, display_name: "Some Hospital" }]);
        expect(read("collaborators.institution.id")).toEqual([{ id: "https://openalex.org/I1", display_name: "University One" }]);
        expect(read("interventions.type.id")).toEqual(["Drug"]);
        expect(read("countries").map((c) => c.id)).toEqual(["https://openalex.org/countries/GB", "https://openalex.org/countries/US"]);
        expect(read("start_year")).toBe(2020);
        expect(read("ids.nct")).toBe(null);
        for (const c of facetConfigs(T)) if (c.extractFn) expect(() => c.extractFn({}), c.key).not.toThrow();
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
    it("one item per trial with its link types; unheld trials stay text", () => {
        const items = workTrialItems({ clinical_trials: [
            { id: "https://openalex.org/R1", registration_numbers: ["NCT01131676"], link_type: "results" },
            { id: "https://openalex.org/R1", registration_numbers: ["NCT01131676", "2009-016051-36"], link_type: "citation" },
            { id: null, registration_numbers: ["ACTRN12620000445976"], link_type: "citation" },
        ] });
        expect(items).toEqual([
            { id: "https://openalex.org/R1", display_name: "NCT01131676 (results, citation)" },
            { id: null, display_name: "ACTRN12620000445976 (citation)" },
        ]);
        expect(workTrialItems({})).toEqual([]);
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
        expect(labels).toEqual(["Registration", "Status", "Phases", "Design", "Enrollment", "Start"]);
        const tl = trialTimeline(t, "2026-12-10");
        expect(tl.map((r) => r.label)).toEqual(["Registered", "Starts"]);
        expect(tl[1]).toMatchObject({ date: "Jan 2030", estimated: true, future: true });
        expect(eligibilitySummary({ accepts_female: true, accepts_male: true, minimum_age_years: 18, maximum_age_years: null, accepts_healthy_volunteers: false }))
            .toBe("All sexes · Ages 18 and over · No healthy volunteers");
        expect(eligibilitySummary(null)).toBe("");
    });

    it("the head names the trial and its registry number, and links the API's trial path", () => {
        expect(recordDescription(T, { ...trial, status: { display_name: "Completed" } }))
            .toMatch(/^Phase 2\/Phase 3 randomized controlled trial \(NCT00000001\); completed; 120 participants; in 2 countries/);
        const ld = recordJsonLd(T, trial);
        expect(ld["@type"]).toBe("MedicalTrial");
        expect(ld.url).toBe("https://openalex.org/clinical-trials/R123");
        expect(apiUrl(trial)).toBe("https://api.openalex.org/clinical-trials/R123");
    });
});

describe("trial vocabulary ids shorten like entity ids", () => {
    it("phase, status and intervention-type filters carry their vocabulary for typed search", () => {
        withFlag(true);
        for (const key of ["phases.id", "status.id", "interventions.type.id"]) {
            const opts = getFacetConfig(T, key)?.localOptions;
            expect(opts?.length, key).toBeGreaterThan(2);
            expect(opts.every((o) => o.id.startsWith("https://openalex.org/") && o.display_name), key).toBe(true);
        }
    });

    it("phase, status and intervention type filter values are short", () => {
        expect(openalexId.getShortId("https://openalex.org/trial-phases/phase-3")).toBe("phase-3");
        expect(openalexId.getShortId("https://openalex.org/trial-statuses/recruiting")).toBe("recruiting");
        expect(openalexId.getShortId("https://openalex.org/intervention-types/drug")).toBe("drug");
    });
});

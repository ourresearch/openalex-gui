// oxjob #3374 — /trial-statuses/<id> and /intervention-types/<id>: a record page each, since the
// API and the help pages give those URLs as ids; no search page, since the API's query engine
// doesn't take the two lists as entities.
import { describe, it, expect, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "@vue/server-renderer";
import { getEntityConfig, getEntityConfigs, getEntitiesForBrowser } from "@/entityConfigs";
import { facetConfigs, facetCategories } from "@/facetConfigs";
import { getFacetConfig } from "@/facetConfigUtils";
import { recordDescription } from "@/seo/recordHead.mjs";
import { parseRecordPath, pathFromApiId, worksListPlan, RECORD_TYPE_NAMES } from "@/ssr/recordRoutes";
import { isRecordPath } from "../../server/recordHttpCache.mjs";
import * as openalexId from "@/openalexId";

vi.mock("@/router", () => ({ default: {} }));
vi.mock("@/store", () => ({ default: {} }));
vi.mock("@/url", () => ({ url: {} }));
vi.mock("@/api", () => ({ api: {} }));
const { default: filters } = await import("@/filters");
const { default: EntityDatumRow } = await import("@/components/Entity/EntityDatumRow.vue");

const RECORDS = {
    "trial-statuses": {
        id: "https://openalex.org/trial-statuses/active-not-recruiting", display_name: "Active, not recruiting",
        description: "The study is under way.", clinical_trials_count: 23759,
    },
    "intervention-types": {
        id: "https://openalex.org/intervention-types/drug", display_name: "Drug",
        description: "A medicine or other chemical substance, including placebo.", clinical_trials_count: 220706,
    },
};
const TRIALS_FILTER = {
    "trial-statuses": "status.id:active-not-recruiting",
    "intervention-types": "interventions.type.id:drug",
};

for (const [type, record] of Object.entries(RECORDS)) {
    describe(type, () => {
        const slug = record.id.split("/").pop();

        it("the API's id is a record page, rendered on the server, with no works list", () => {
            expect(pathFromApiId(record.id)).toBe(`/${type}/${slug}`);
            expect(parseRecordPath(`/${type}/${slug}`).apiPath).toBe(`${type}/${slug}`);
            expect(RECORD_TYPE_NAMES).toContain(type);
            expect(isRecordPath(`/${type}/${slug}`)).toBe(true);
            expect(worksListPlan(type, record)).toBeNull();
            expect(openalexId.parseId(record.id)).toMatchObject({ entityType: type, shortId: slug });
        });

        it("is offered nowhere a search page is", () => {
            expect(getEntityConfig(type).recordPageOnly).toBe(true);
            expect(getEntitiesForBrowser().map((c) => c.name)).not.toContain(type);
            expect(getEntityConfigs().filter((c) => c.hasSerp).map((c) => c.name)).not.toContain(type);
            expect(openalexId.ALL_ENTITY_TYPES).not.toContain(type);
        });

        it("has a facet for every row its page shows, and none about works", () => {
            const cfg = getEntityConfig(type);
            for (const key of [...cfg.rowsToShowOnEntityPage, ...cfg.metricsToShowOnEntityPage]) {
                expect(getFacetConfig(type, key).extractFn(record), key).toBe(record[key]);
            }
            expect(facetConfigs(type).map((c) => c.key).sort()).toEqual(["clinical_trials_count", "description", "display_name"]);
            for (const c of facetConfigs(type)) expect(facetCategories[type]).toContain(c.category);
        });

        it("its count opens the trials it counts, by a filter trials have", async () => {
            const link = filters.entityTrialsLink(record.id);
            expect(link).toEqual({ name: "Serp", params: { entityType: "clinical-trials" }, query: { filter: TRIALS_FILTER[type] } });
            expect(getFacetConfig("clinical-trials", TRIALS_FILTER[type].split(":")[0]).entityToSelect).toBe(type);

            const app = createSSRApp({ render: () => h(EntityDatumRow, { filterKey: "clinical_trials_count", type, data: record }) });
            app.component("router-link", {
                props: ["to"],
                render() { return h("a", { href: this.to?.query?.filter }, this.$slots.default?.()); },
            });
            app.config.warnHandler = () => {};
            const html = await renderToString(app);
            expect(html).toContain("Clinical trials count:");
            expect(html).toContain(`href="${TRIALS_FILTER[type]}"`);
        });

        it("says what it is and how many trials have it, to search engines", () => {
            expect(recordDescription(type, record)).toMatch(new RegExp(`with ${record.clinical_trials_count.toLocaleString("en-US")} clinical trials`));
        });
    });
}

it("only these two lists link their count to trials", () => {
    expect(filters.entityTrialsLink("https://openalex.org/T10017")).toBeUndefined();
    expect(filters.entityTrialsLink("https://openalex.org/link-types/citation")).toBeUndefined();
});

it("a record that counts works says nothing about trials", () => {
    const role = { display_name: "Software", works_count: 1383972, cited_by_count: 19297254, clinical_trials_count: 0 };
    expect(recordDescription("contributor-roles", role)).toBe("Contributor role with 1,383,972 works and 19,297,254 citations");
});

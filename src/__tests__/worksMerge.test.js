/**
 * oxjob #1437: from 9 Feb 2027 the default works list holds every work. With the switch on, the site names no
 * corpus, old links that name one still run on it, and a lookup that must miss nothing asks for the parts of
 * other works, which corpus=all no longer brings back.
 */
import { describe, it, expect, vi } from "vitest";

const { route } = vi.hoisted(() => {
    globalThis.window = globalThis.window || { addEventListener: () => {}, location: { href: "", origin: "" } };
    return { route: { value: { query: {}, params: { entityType: "works" } } } };
});
vi.mock("@/mergedWorks.mjs", () => ({ WORKS_MERGED: true, WORKS_TOTAL_WORDS: "" }));
vi.mock("@/router", () => ({ default: { currentRoute: route, push: () => Promise.resolve() } }));
vi.mock("@/store", () => ({ default: { state: { serpGroupBy: {} }, getters: {} } }));

import { url } from "@/url";
import filters from "@/filters";
import { getFacetConfig, facetsByCategory } from "@/facetConfigUtils";
import { defaultChipsByEntity } from "@/components/Filter/basicFilterMode";
import { popularFieldKeys } from "@/components/OqlPlayground/builderFieldMeta";
import { v2ToOqo } from "@/components/OqlPlayground/v2ToOqo";
import { worksByIdsUrl, entityWorksListParams } from "@/composables/useCurationDescriptor";
import { reviewWorksParams } from "@/workReviews";

const ROUTE = (query) => ({ query, params: { entityType: "works" } });

describe("the site names no corpus once the corpora merge", () => {
    it("a plain works search and a record's works link send none", () => {
        expect(url.makeApiUrl(ROUTE({ filter: "is_oa:true" }))).not.toMatch(/corpus|xpac/);
        const link = filters.entityWorksLink("https://openalex.org/S4306401266");
        expect(link.query).toEqual({ filter: "primary_location.source.id:s4306401266" });
    });

    it("no picker offers the extended index filter, but an old link's still has its label", () => {
        const offered = facetsByCategory("works", "", ["selectEntity", "boolean", "range", "search"], [])
            .flatMap((c) => c.filterConfigs).filter((c) => c.actions?.includes("filter")).map((c) => c.key);
        expect(offered).toContain("is_traditional");
        expect(offered).not.toContain("is_xpac");
        expect(getFacetConfig("works", "is_xpac").displayName).toBe("extended index");
    });

    it("the traditional scholarly work filter comes first: a default chip, and popular in the builder", () => {
        expect(defaultChipsByEntity.works.map((c) => c.key)).toContain("is_traditional");
        expect(popularFieldKeys("works")).toContain("is_traditional");
    });

    it("the builder leaves out the default corpus and keeps core", () => {
        const tree = { entity: { id: "works" } };
        expect(v2ToOqo({ tree, getRows: "works", corpus: "all" })).toEqual({ get_rows: "works" });
        expect(v2ToOqo({ tree, getRows: "works", corpus: "core" })).toEqual({ get_rows: "works", corpus: "core" });
    });
});

describe("old links keep their corpus", () => {
    it("pass it to the API as they always did", () => {
        expect(url.makeApiUrl(ROUTE({ corpus: "core" }))).toContain("corpus=core");
        expect(url.makeApiUrl(ROUTE({ corpus: "expansion" }))).toContain("corpus=expansion");
        expect(url.makeApiUrl(ROUTE({ include_xpac: "true" }))).toContain("include_xpac=true");
        // the API and alerts read include_xpac=false as core
        expect(url.makeApiUrl(ROUTE({ include_xpac: "false" }))).toContain("corpus=core");
    });

    it("are recognized in every vocabulary", () => {
        expect(url.namedCorpus({})).toBeNull();
        expect(url.namedCorpus({ filter: "is_oa:true" })).toBeNull();
        expect(url.namedCorpus({ corpus: "core" })).toBe("core");
        expect(url.namedCorpus({ corpus: "Expansion" })).toBe("expansion");
        expect(url.namedCorpus({ corpus: "all" })).toBe("all");
        expect(url.namedCorpus({ include_xpac: "true" })).toBe("all");
        // the extended index filter narrows include_xpac=true, as it does in the API
        expect(url.namedCorpus({ include_xpac: "true", filter: "is_oa:true,is_xpac:true" })).toBe("expansion");
        expect(url.namedCorpus({ filter: "is_oa:true,is_xpac:true" })).toBe("expansion");
        expect(url.namedCorpus({ filter: "is_xpac:false" })).toBe("core");
        expect(url.namedCorpus({ oql: "works (core corpus)" }, { corpus: "core" })).toBe("core");
        expect(url.namedCorpus({ oql: "works" }, { get_rows: "works" })).toBeNull();
        // a classic link never reads the last query's echo
        expect(url.namedCorpus({ filter: "is_oa:true" }, { corpus: "core" })).toBeNull();
    });

    it("lose only the corpus and the page on the way to the normal view", () => {
        expect(url.withoutCorpus({ corpus: "core", page: "3", filter: "is_oa:true", sort: "cited_by_count:desc" }))
            .toEqual({ filter: "is_oa:true", sort: "cited_by_count:desc" });
        expect(url.withoutCorpus({ include_xpac: "true", filter: 'is_xpac:true,title.search:"a, b"' }))
            .toEqual({ filter: 'title.search:"a, b"' });
        expect(url.withoutCorpus({ filter: "is_xpac:true", search: "kelp" })).toEqual({ search: "kelp" });
    });
});

describe("lookups that must miss nothing ask for the parts of other works", () => {
    it("the owner's list, works by id and a work's reviews", () => {
        const owner = entityWorksListParams({ filter: "f", sort: "s", perPage: 25, page: 1, owner: true });
        expect(owner).toEqual({ filter: "f", sort: "s", "per-page": 25, page: 1, include_parts: "true" });
        expect(worksByIdsUrl("https://api.openalex.org", ["W1"])).toContain("&include_parts=true&");
        expect(reviewWorksParams(["W1"])).toMatchObject({ include_parts: "true" });
        expect(reviewWorksParams(["W1"])).not.toHaveProperty("include_xpac");
    });
});

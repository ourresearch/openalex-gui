/**
 * oxjob #3642: the works Publisher facet grouped by host_organization_lineage, which also holds
 * the institutions that run repositories, so NIH, GBIF and arXiv ranked as publishers (50 of the
 * top-10 entries over 20 searches) and choosing one asked publishers/I... for a 404. Its groups
 * now come from publisher_lineage, publishers only; the chips still filter on the canonical key.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.hoisted(() => {
    globalThis.window = globalThis.window || { addEventListener: () => {}, location: { href: "", origin: "" } };
});

vi.mock("@/router", () => ({
    default: {
        currentRoute: { value: { query: {}, params: { entityType: "works" } } },
        push: () => Promise.resolve(),
    },
}));
vi.mock("@/store", () => ({ default: { state: { useV2: false, user: {} } } }));
vi.mock("axios", () => ({ default: { get: vi.fn(), request: vi.fn() } }));

import axios from "axios";
import { api } from "@/api";
import { url } from "@/url";
import { groupByColumn } from "@/facetConfigUtils";

const KEY = "primary_location.source.host_organization_lineage";
const PUBLISHERS = "primary_location.source.publisher_lineage";

describe("Publisher facet groups (#3642)", () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it("counts groups by publisher_lineage", () => {
        expect(groupByColumn("works", KEY)).toBe(PUBLISHERS);
        expect(groupByColumn("works", "primary_topic.id")).toBe("primary_topic.id");
        expect(groupByColumn("works", `${KEY}:include_unknown`)).toBe(`${PUBLISHERS}:include_unknown`);
    });

    it("asks the API for publisher groups and keeps the chips on the canonical key", async () => {
        axios.get.mockResolvedValue({ data: { group_by: [
            { key: "https://openalex.org/P4310320990", key_display_name: "Elsevier BV", count: 90 },
        ] } });
        const groups = await api.getGroups("works", KEY, { hideUnknown: true, filters: [] });
        const asked = new URL(axios.get.mock.calls[0][0]);
        expect(asked.searchParams.get("group_by")).toBe(PUBLISHERS);
        expect(groups.map(g => g.key)).toEqual([KEY]);
    });

    it("names the publisher column in every facet's summary link", () => {
        const link = new URL(url.makeGroupByUrl("works", `publication_year,${KEY}`, { isMultipleGroups: true }));
        expect(link.searchParams.get("group_bys")).toBe(`publication_year,${PUBLISHERS}`);
    });

    it("groups an OQL query's works by publisher_lineage", () => {
        const link = api.makeOqoGroupByUrl({ get_rows: "works", filter_rows: [] }, KEY);
        const oqo = JSON.parse(decodeURIComponent(link.split("oqo=")[1].split("&")[0]));
        expect(oqo.group_by).toEqual([{ column_id: PUBLISHERS }]);
    });
});

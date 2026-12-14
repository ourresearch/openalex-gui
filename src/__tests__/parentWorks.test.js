// oxjob #2065 — parent and child works: works facets, the link-types vocabulary (named
// relationships until oxjob #2481 / #2724), the work page's "Parent work" row and "Parts"
// metric. `volume.id` is retired.
import { describe, it, expect } from "vitest";
import { getFacetConfig, canonicalFilterKey } from "@/facetConfigUtils";
import { getEntityConfig, metricsPriorityOrder } from "@/entityConfigs";
import { filtersFromUrlStr, filtersAsUrlStr } from "@/filterConfigs";
import { parseRecordPath, pathFromApiId, worksListPlan } from "@/ssr/recordRoutes";
import * as openalexId from "@/openalexId";
import { entityLinkItems } from "@/components/Entity/entityDatumValues";

// parent_works items before 7 Dec 2026 carry both names; after it, link_type only.
const BOOK = { id: "https://openalex.org/W3109397498", display_name: "A book", relationship: "volume", link_type: "volume" };
const SUBWORK_OF = { id: "https://openalex.org/W3109397498", display_name: "A book", link_type: "subwork" };

describe("parent and child works", () => {
  it("the volume facet is gone; parent work replaces it", () => {
    expect(getFacetConfig("works", "volume.id")).toBeFalsy();
    const fc = getFacetConfig("works", "parent_works.id");
    expect(fc.entityToSelect).toBe("works");
    expect(fc.displayName).toBe("parent work");
    expect(fc.category).toBe("source");
    expect(fc.actions).toEqual(["filter", "group_by"]);
  });

  it("the work page links each parent work, and shows no row when there is none", () => {
    const fc = getFacetConfig("works", "parent_works.id");
    expect(entityLinkItems(fc.extractFn({ parent_works: [BOOK] }))).toEqual([BOOK]);
    expect(fc.extractFn({ parent_works: [] })).toEqual([]);
    const rows = getEntityConfig("works").rowsToShowOnEntityPage;
    // In the source block: Source, its Publisher (oxjob #2881), then the parent work.
    expect(rows.indexOf("parent_works.id")).toBe(rows.indexOf("primary_location.source.host_organization_lineage") + 1);
    expect(rows.indexOf("parent_works.id")).toBeGreaterThan(rows.indexOf("primary_location.source.id"));
  });

  it("the parts metric reads child_works_count and is not dropped from the metrics", () => {
    const fc = getFacetConfig("works", "child_works_count");
    expect(fc.type).toBe("range");
    expect(fc.displayNameOnEntityPage).toBe("parts");
    expect(fc.extractFn({ child_works_count: 12 })).toBe(12);
    expect(getEntityConfig("works").metricsToShowOnEntityPage).toContain("child_works_count");
    expect(metricsPriorityOrder).toContain("child_works_count");
  });

  it("the other works facets carry the API's labels and a category", () => {
    for (const [key, label] of [
      ["parent_works.link_type", "link type to parent work"],
      ["has_parent_work", "has parent work"],
      ["lineage", "work lineage"],
      ["child_works_count", "child works count"],
    ]) {
      const fc = getFacetConfig("works", key);
      expect(fc.displayName, key).toBe(label);
      expect(fc.category, key).toBe("other");
    }
    expect(getFacetConfig("works", "lineage").actions).toEqual(["filter"]);
    expect(getFacetConfig("works", "has_parent_work").extractFn({ parent_works: [] })).toBe(false);
    expect(getFacetConfig("works", "has_parent_work").extractFn({})).toBe(false);
  });

  it("parent_works.link_type selects from link-types and reads either name", () => {
    const lt = getFacetConfig("works", "parent_works.link_type");
    expect(lt.entityToSelect).toBe("link-types");
    expect(lt.actions).toEqual(["filter", "group_by"]);
    expect(lt.extractFn({ parent_works: [BOOK] })).toEqual(["volume"]);
    expect(lt.extractFn({ parent_works: [SUBWORK_OF] })).toEqual(["subwork"]);
    expect(lt.extractFn({ parent_works: [{ ...BOOK, link_type: undefined }] })).toEqual(["volume"]);
    expect(lt.extractFn({})).toEqual([]);
  });

  it("old parent_works.relationship links fold to parent_works.link_type", () => {
    expect(canonicalFilterKey("works", "parent_works.relationship")).toBe("parent_works.link_type");
    expect(filtersAsUrlStr(filtersFromUrlStr("works", "parent_works.relationship:volume")))
      .toBe("parent_works.link_type:volume");
    expect(filtersAsUrlStr(filtersFromUrlStr("works", "parent_works.link_type:subwork")))
      .toBe("parent_works.link_type:subwork");
  });

  it("link-types entity filters works by parent_works.link_type", () => {
    expect(getEntityConfig("relationships")).toBeFalsy();
    const ec = getEntityConfig("link-types");
    expect(ec.filterKey).toBe("parent_works.link_type");
    expect(ec.hasAutocomplete).toBe(false); // /autocomplete/link-types 404s: values load from /link-types
    expect(ec.rowsToShowOnEntityPage).toEqual(["description"]);
    expect(ec.metricsToShowOnEntityPage).toEqual(["works_count"]);
    expect(ec.displayName).toBe("link types");
    expect(ec.descr).not.toMatch(/volume/i); // part-of values come from the API, never hard-coded
    expect(worksListPlan("link-types").filterKey).toBe("parent_works.link_type");
  });

  it("link-types has works_count but no cited_by_count facet", () => {
    expect(getFacetConfig("link-types", "works_count")).toBeTruthy();
    expect(getFacetConfig("link-types", "description")).toBeTruthy();
    expect(getFacetConfig("link-types", "display_name").isIdentityColumn).toBe(true);
    expect(getFacetConfig("link-types", "cited_by_count")).toBeFalsy();
  });

  it("link-type ids normalize and classify, and old relationships ids become link-types", () => {
    for (const id of [
      "https://openalex.org/link-types/data-series",
      "link-types/data-series",
      "https://openalex.org/relationships/data-series",
      "relationships/data-series",
    ]) {
      expect(openalexId.normalizeId(id), id).toBe("link-types/data-series");
      expect(openalexId.getEntityType(id), id).toBe("link-types");
      expect(openalexId.getShortId(id), id).toBe("data-series");
    }
    expect(openalexId.ALL_ENTITY_TYPES).toContain("link-types");
    expect(openalexId.ALL_ENTITY_TYPES).not.toContain("relationships");
  });

  it("record pages: /relationships/<slug> 301s to /link-types/<slug>", () => {
    expect(parseRecordPath("/link-types/subwork")).toMatchObject({
      type: "link-types", apiPath: "link-types/subwork", canonicalPath: "/link-types/subwork",
    });
    // The record middleware 301s whenever the path differs from canonicalPath.
    expect(parseRecordPath("/relationships/volume")).toMatchObject({
      type: "link-types", apiPath: "link-types/volume", canonicalPath: "/link-types/volume",
    });
    expect(pathFromApiId("https://openalex.org/link-types/subwork")).toBe("/link-types/subwork");
    expect(pathFromApiId("https://openalex.org/relationships/volume")).toBe("/link-types/volume");
  });
});

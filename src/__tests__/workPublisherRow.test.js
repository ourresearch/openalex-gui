// oxjob #2881: a work page shows its primary source's publisher, by the
// source page's rule (#2880): any source type with a host, not repositories.
import { describe, it, expect } from "vitest";
import { getFacetConfig } from "@/facetConfigUtils";
import { getEntityConfig } from "@/entityConfigs";

const KEY = "primary_location.source.host_organization_lineage";
const publisher = (work) => getFacetConfig("works", KEY).extractFn(work);
const sae = {
  host_organization: "https://openalex.org/P4322614468",
  host_organization_name: "SAE International",
};

describe("work page publisher row (#2881)", () => {
  it("sits right after the Source row", () => {
    const rows = getEntityConfig("works").rowsToShowOnEntityPage;
    expect(rows.indexOf(KEY)).toBe(rows.indexOf("primary_location.source.id") + 1);
  });

  it.each(["journal", "conference", "book series", "ebook platform", "other"])(
    "%s with a host shows it",
    (type) => {
      expect(publisher({ primary_location: { source: { type, ...sae } } })).toEqual({
        id: "https://openalex.org/P4322614468",
        display_name: "SAE International",
      });
    },
  );

  it("repository copy shows no row", () => {
    expect(publisher({ primary_location: { source: {
      type: "repository",
      host_organization: "https://openalex.org/I887064364",
      host_organization_name: "University of Amsterdam",
    } } })).toBeUndefined();
  });

  it("source with no host shows no row", () => {
    expect(publisher({ primary_location: { source: { type: "journal", host_organization: null } } })).toBeUndefined();
  });

  it("work with no source shows no row", () => {
    expect(publisher({ primary_location: { source: null } })).toBeUndefined();
    expect(publisher({ primary_location: null })).toBeUndefined();
  });
});

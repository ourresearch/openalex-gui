// oxjob #1709: the works facet `publication_date_precision` (day, month or year:
// how much of publication_date the work's record states; null when we can't tell).
// Locks the shape the filter dialog and group-by need, the value labels, and the
// label elastic-api's label-consistency gate checks.
import { describe, it, expect } from "vitest";
import { facetConfigs } from "@/facetConfigs";
import { getFacetConfig, facetsByCategory } from "@/facetConfigUtils";
import { createDisplayFilter } from "@/filterConfigs";

describe("works facet publication_date_precision", () => {
  const config = getFacetConfig("works", "publication_date_precision");

  it("exists on works with the registry's label", () => {
    expect(config).toBeTruthy();
    expect(config.entityToFilter).toBe("works");
    expect(config.type).toBe("selectEntity");
    expect(config.entityToSelect).toBeUndefined(); // values come from group_by
    expect(config.category).toBe("dates");
    expect(config.displayName.toLowerCase()).toBe("publication date precision");
    expect(config.actions).toEqual(["filter", "group_by"]);
    expect(config.actionsPopular).toEqual([]);
  });

  it("is a works-only facet", () => {
    for (const entity of ["authors", "sources", "institutions"]) {
      expect(facetConfigs(entity).some((c) => c.key === "publication_date_precision")).toBe(false);
    }
  });

  it("shows in the picker under dates", () => {
    const dates = facetsByCategory("works", "", ["selectEntity"], []).find(
      (cat) => cat.displayName === "dates",
    );
    expect(dates.filterConfigs.map((c) => c.key)).toContain("publication_date_precision");
  });

  it("names its values Day, Month, Year and the missing bucket Unknown", () => {
    const name = (value) =>
      createDisplayFilter("works", "publication_date_precision", value, false, value).displayValue;
    expect(name("day")).toBe("Day");
    expect(name("month")).toBe("Month");
    expect(name("year")).toBe("Year");
    expect(name("unknown")).toBe("Unknown");
  });

  it("writes the filter the API reads", () => {
    const f = createDisplayFilter("works", "publication_date_precision", "month", true, "Month");
    expect(f.asStr).toBe("publication_date_precision:!month");
  });
});

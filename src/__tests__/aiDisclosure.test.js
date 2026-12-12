// oxjob #2788: has_ai_disclosure (the work itself says AI was used to make it) and ai_disclosure (that statement).
// Locks the filter's shape, the labels elastic-api's label-consistency gate checks, and the work page row.
import { describe, it, expect } from "vitest";
import { facetConfigs } from "@/facetConfigs";
import { getFacetConfig } from "@/facetConfigUtils";
import { getEntityConfig } from "@/entityConfigs";
import { createDisplayFilter } from "@/filterConfigs";

describe("AI disclosure on works", () => {
  it("is a yes/no filter that a user can group by and show as a column", () => {
    const config = getFacetConfig("works", "has_ai_disclosure");
    expect(config.type).toBe("boolean");
    expect(config.displayName).toBe("has AI disclosure");
    expect(config.actions).toEqual(["filter", "column", "group_by"]);
  });

  it("never says that no AI was used: no means we found no statement", () => {
    expect(getFacetConfig("works", "has_ai_disclosure").booleanValues[0]).toBe("No AI disclosure found");
  });

  it("writes the filter the API reads", () => {
    expect(createDisplayFilter("works", "has_ai_disclosure", true, false, "x").asStr).toBe("has_ai_disclosure:true");
  });

  it("shows the statement on the work page, and nothing when there is none", () => {
    expect(getEntityConfig("works").rowsToShowOnEntityPage).toContain("ai_disclosure");
    const { extractFn, displayName } = getFacetConfig("works", "ai_disclosure");
    expect(displayName).toBe("AI disclosure");
    expect(extractFn({ ai_disclosure: "ChatGPT was used for proofreading." })).toBe("ChatGPT was used for proofreading.");
    expect(extractFn({ ai_disclosure: null })).toBeUndefined();
    expect(extractFn({})).toBeUndefined();
  });

  it("is on works only", () => {
    for (const entity of ["authors", "sources", "institutions"]) {
      expect(facetConfigs(entity).some((c) => c.key.endsWith("ai_disclosure"))).toBe(false);
    }
  });
});

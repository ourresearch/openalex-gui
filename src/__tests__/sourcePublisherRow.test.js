// oxjob #2880: a source page shows its publisher for every source
// type that has a host organization, not only journals. Repositories keep the
// row hidden: their host is the institution that runs them.
import { describe, it, expect } from "vitest";
import { getFacetConfig } from "@/facetConfigUtils";

const publisher = (source) => getFacetConfig("sources", "publisher").extractFn(source);
const host = {
  host_organization: "https://openalex.org/P4322614468",
  host_organization_name: "SAE International",
};

describe("source page publisher row (#2880)", () => {
  it.each(["journal", "conference", "book series", "ebook platform", "other"])(
    "%s with a host organization shows it",
    (type) => {
      expect(publisher({ type, ...host })).toEqual({
        id: "https://openalex.org/P4322614468",
        display_name: "SAE International",
      });
    },
  );

  it("conference with no host organization shows no row", () => {
    expect(publisher({ type: "conference", host_organization: null, host_organization_name: null })).toBeUndefined();
  });

  it("repository keeps the row hidden", () => {
    expect(publisher({
      type: "repository",
      host_organization: "https://openalex.org/I67311998",
      host_organization_name: "European Organization for Nuclear Research",
    })).toBeUndefined();
  });
});

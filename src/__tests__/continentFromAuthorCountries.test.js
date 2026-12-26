// oxjob #4001: an author's country can come from the affiliation's address when no institution matched, so the
// Continent and Global South columns read authorships[].countries, as the API's filters do.
import { describe, it, expect } from "vitest";
import { getFacetConfig } from "@/facetConfigUtils";
import { continentForCountryCode } from "@/continents";

const seat = (countries, institutions = []) => ({ countries, institutions });

describe("continent and Global South columns read the authors' countries (#4001)", () => {
  const continent = getFacetConfig("works", "authorships.institutions.continent");
  const globalSouth = getFacetConfig("works", "authorships.institutions.is_global_south");

  it("a country with no matched institution still has a continent", () => {
    const work = { authorships: [seat(["IN"]), seat(["US", "GB"], [{ country_code: "US" }, { country_code: "GB" }]), seat(["IN"])] };
    expect(continent.extractFn(work)).toEqual(["Asia", "North America", "Europe"]);
    expect(globalSouth.extractFn(work)).toBe(true);
  });

  it("no country, no continent", () => {
    expect(continent.extractFn({ authorships: [seat([]), {}] })).toEqual([]);
    expect(continent.extractFn({})).toEqual([]);
    expect(globalSouth.extractFn({ authorships: [seat(["FR"]), {}] })).toBe(false);
  });

  it("puts each country where the API does (Russia read as Asia; four territories had no continent)", () => {
    expect(["RU", "SH", "GS", "HM", "BV"].map(continentForCountryCode))
      .toEqual(["Europe", "Africa", "South America", "Antarctica", "Antarctica"]);
  });

  it("the CSV reads the same field", () => {
    expect(continent.column.export).toEqual({ path: "authorships.countries", recipe: "country_to_continent" });
  });
});

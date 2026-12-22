// Works CSV export: the "Publisher" column and its ":ids" sibling must point at flat-paths the
// users-api flatten actually emits (ZD 30737, oxjob #3858). flatten_value() of a work yields
// primary_location.source.{host_organization, host_organization_name, host_organization_lineage,
// host_organization_lineage_names}; there is no primary_location.source.host_organization_lineage.display_name
// or .id, so those exported blank.
import { describe, it, expect } from "vitest";
import { getColumnExportSpec } from "@/components/Results/Table/columnConfig";

const KEY = "primary_location.source.host_organization_lineage";

describe("works export: publisher columns", () => {
    it("names column exports the primary source's host_organization_name", () => {
        const spec = getColumnExportSpec("works", KEY);
        expect(spec.path).toBe("primary_location.source.host_organization_name");
        expect(spec.recipe).toBeUndefined();
    });

    it(":ids column exports the primary source's host_organization as bare ids", () => {
        const spec = getColumnExportSpec("works", `${KEY}:ids`);
        expect(spec.path).toBe("primary_location.source.host_organization");
        expect(spec.recipe).toBe("bare_openalex_id");
    });

    it("keeps the header label unchanged", () => {
        const names = getColumnExportSpec("works", KEY);
        const ids = getColumnExportSpec("works", `${KEY}:ids`);
        expect(ids.header).toBe(`${names.header} IDs`);
    });
});

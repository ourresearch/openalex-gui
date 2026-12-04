// Awards CSV export: the "Awarded institution" column and its ":ids" sibling must
// point at flat-paths the users-api flatten actually emits (ZD 28851, oxjob #2906).
// flatten_value() of an award's institution_awarded list yields
// institution_awarded.{id,display_name,ror,country_code,type,lineage}; there is no
// institution_awarded.lineage.display_name / .lineage.id, so those exported blank.
import { describe, it, expect } from "vitest";
import { getColumnExportSpec } from "@/components/Results/Table/columnConfig";

describe("awards export: awarded institution columns", () => {
    it("names column exports institution_awarded.display_name", () => {
        const spec = getColumnExportSpec("awards", "institution_awarded.lineage");
        expect(spec.path).toBe("institution_awarded.display_name");
        expect(spec.recipe).toBeUndefined();
    });

    it(":ids column exports institution_awarded.id as bare ids", () => {
        const spec = getColumnExportSpec("awards", "institution_awarded.lineage:ids");
        expect(spec.path).toBe("institution_awarded.id");
        expect(spec.recipe).toBe("bare_openalex_id");
    });

    it("keeps the header label unchanged", () => {
        const names = getColumnExportSpec("awards", "institution_awarded.lineage");
        const ids = getColumnExportSpec("awards", "institution_awarded.lineage:ids");
        expect(ids.header).toBe(`${names.header} IDs`);
    });
});

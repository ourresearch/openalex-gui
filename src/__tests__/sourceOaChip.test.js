// oxjob #3532 (ZD 30076): a repository's card never reads 'toll-access'.
import { describe, it, expect } from "vitest";
import { sourceOaChip } from "@/sourceOaChip";

describe("source card open-access word", () => {
  it("shows no word on a repository that isn't fully open (HARVEST S7407063267)", () => {
    expect(sourceOaChip({ type: "repository", is_oa: false })).toBeNull();
  });
  it("says open access on a fully open repository (arXiv, Zenodo)", () => {
    expect(sourceOaChip({ type: "repository", is_oa: true })).toBe("open access");
  });
  it("keeps journals and other venues as before", () => {
    expect(sourceOaChip({ type: "journal", is_oa: false })).toBe("toll-access");
    expect(sourceOaChip({ type: "journal", is_oa: true })).toBe("open access");
    expect(sourceOaChip({ type: "conference", is_oa: false })).toBe("toll-access");
  });
  it("is empty with no source", () => {
    expect(sourceOaChip(null)).toBeNull();
  });
});

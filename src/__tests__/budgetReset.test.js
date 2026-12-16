import { describe, it, expect } from "vitest";
import { budgetReset } from "@/budgetReset";

describe("budgetReset (oxjob #3584)", () => {
    const now = new Date("2026-12-16T20:00:00Z");
    it("reads the caller's own time from resets_at", () => {
        expect(budgetReset("2026-12-17T14:37:00.000Z", now)).toEqual({ clock: "14:37 UTC", hours: 18, minutes: 37 });
    });
    it("falls back to midnight UTC when resets_at is missing", () => {
        expect(budgetReset(undefined, now)).toEqual({ clock: "00:00 UTC", hours: 4, minutes: 0 });
        expect(budgetReset("not a date", now).clock).toBe("00:00 UTC");
    });
});

// oxjob #1437: ?preview=merged shows one page as it will be after the 9 Feb 2027 merge. The site asks the API for
// the same preview, only at the addresses that take it (others answer 400), and changes nothing without it.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.hoisted(() => { globalThis.window = { addEventListener: () => {}, location: { href: "", origin: "", search: "" } }; });
vi.mock("@/utils/env", () => ({ hasBrowser: true, isServerRender: false, isHydrating: () => false, setHydrating: () => {} }));
vi.mock("@/mergedWorks.mjs", () => ({ WORKS_MERGED: false, WORKS_TOTAL_WORDS: "" }));

import { defaultCorpus, everyWorkParam, installPreview, withPreview, worksMerged } from "@/worksCorpus";
import { searchQueryKey } from "@/savedSearchIdentity";

const API = "https://api.openalex.org";
const at = (path) => withPreview(API + path, API);

beforeEach(() => { window.location.search = "?filter=is_oa:true&preview=merged"; });

describe("?preview=merged", () => {
    it("turns the merge on for the page", () => {
        expect([worksMerged(), defaultCorpus(), everyWorkParam()]).toEqual([true, "all", "include_parts"]);
    });

    it("reaches the works list, its autocomplete and the OQL addresses", () => {
        expect(at("/works?filter=is_oa:true")).toBe(`${API}/works?filter=is_oa:true&preview=merged`);
        expect(at("/autocomplete/works?q=kelp")).toBe(`${API}/autocomplete/works?q=kelp&preview=merged`);
        expect(at("/?mailto=ui@openalex.org")).toBe(`${API}/?mailto=ui@openalex.org&preview=merged`);
        expect(at("/query")).toBe(`${API}/query?preview=merged`);
        expect(at("/query/oql/works")).toBe(`${API}/query/oql/works?preview=merged`);
    });

    it("leaves every other address alone", () => {
        for (const path of ["/authors?filter=x", "/works/W1", "/autocomplete?q=kelp", "/entities", "/collections"]) {
            expect(at(path)).toBe(API + path);
        }
        expect(withPreview("https://user.openalex.org/works?x=1", API)).toBe("https://user.openalex.org/works?x=1");
    });

    it("is added once", () => {
        expect(at("/works?preview=merged&page=2")).toBe(`${API}/works?preview=merged&page=2`);
        expect(withPreview(at("/works"), API)).toBe(`${API}/works?preview=merged`);
    });

    it("rides on every request the app sends", () => {
        let run;
        installPreview({ interceptors: { request: { use: (fn) => { run = fn; } } } }, API);
        expect(run({ url: `${API}/works?page=1` }).url).toBe(`${API}/works?page=1&preview=merged`);
    });

    it("is no part of a saved search's query", () => {
        expect(searchQueryKey("/works", { filter: "is_oa:true", preview: "merged" }))
            .toBe(searchQueryKey("/works", { filter: "is_oa:true" }));
    });
});

describe("without it", () => {
    it("nothing changes", () => {
        for (const search of ["", "?preview=banana"]) {
            window.location.search = search;
            expect([worksMerged(), defaultCorpus(), everyWorkParam()]).toEqual([false, "core", "include_xpac"]);
            expect(at("/works?filter=is_oa:true")).toBe(`${API}/works?filter=is_oa:true`);
        }
    });
});

// oxjob #3635: LibKey "Read through your library" links: the link, which works get one, which library wins,
// accent-blind search, the browser's own choice, and the store's getters.
import { describe, it, expect, vi } from "vitest";
import axios from "axios";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock("@/url", () => ({ url: {} }));
vi.mock("@/api", () => ({ api: {} }));
vi.mock("@/navigation", () => ({ navigation: { push: vi.fn() } }));
vi.mock("@/apiConfig", () => ({ urlBase: { userApi: "https://user.test" }, axiosConfig: () => ({}) }));
vi.mock("@/apiConfig.js", () => ({ urlBase: { userApi: "https://user.test" }, axiosConfig: () => ({}) }));
vi.mock("@/util", () => ({ sanitizeRedirectPath: (x) => x }));
vi.mock("@/components/Entity/claimCopy.js", () => ({ orcidAutoClaim: vi.fn() }));
vi.mock("@/store/magicLoginConfig.js", () => ({ magicLoginConfig: () => ({}) }));
import {
    bareDoi, chooseLibrary, encodeDoiPath, foldForSearch, isLibkeyWork, libkeyUrl, matchLibraries,
    readBrowserLibrary, readNotListed, writeBrowserLibrary, writeNotListed, BROWSER_LIBRARY_KEY,
} from "@/libkey";
import libkeyStore from "@/store/libkey.store";
import userStore, { signedOutUser } from "@/store/user.store";

function memoryStorage(initial = {}) {
    const m = new Map(Object.entries(initial));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        _map: m,
    };
}

const article = (over = {}) => ({
    doi: "https://doi.org/10.1021/acs.cgd.7b00678",
    type: "article",
    primary_location: { is_oa: false, source: { type: "journal" } },
    ...over,
});

describe("the link", () => {
    it("is LibKey's library link with utm_source=openalex", () => {
        expect(libkeyUrl(1390, "https://doi.org/10.1021/acs.cgd.7b00678"))
            .toBe("https://libkey.io/libraries/1390/10.1021/acs.cgd.7b00678?utm_source=openalex");
    });

    it("keeps a DOI's parentheses and slashes and encodes <, >, :, ; and #", () => {
        const doi = "https://doi.org/10.1002/(sici)1097-4571(199703)48:3<274::aid-asi8>3.0.co;2-u";
        expect(libkeyUrl(411, doi)).toBe("https://libkey.io/libraries/411/10.1002/(sici)1097-4571(199703)"
            + "48%3A3%3C274%3A%3Aaid-asi8%3E3.0.co%3B2-u?utm_source=openalex");
        expect(encodeDoiPath("10.1000/a#b?c")).toBe("10.1000/a%23b%3Fc");
    });

    it("never lets a DOI climb out of the library's path", () => {
        expect(libkeyUrl(411, "10.1234/../../x")).toBe(
            "https://libkey.io/libraries/411/10.1234/%2E%2E/%2E%2E/x?utm_source=openalex");
        expect(encodeDoiPath("10.1234/./x")).toBe("10.1234/%2E/x");
        expect(bareDoi("10.1000/abc def")).toBeNull();
        expect(bareDoi("10.1000/abc\nhttps://evil.example")).toBeNull();
    });

    it("needs a library id and a DOI", () => {
        expect(libkeyUrl(null, "10.1/x")).toBeNull();
        expect(libkeyUrl("abc", "10.1000/x")).toBeNull();
        expect(libkeyUrl(0, "10.1000/x")).toBeNull();
        expect(libkeyUrl(411, null)).toBeNull();
        expect(libkeyUrl(411, "not a doi")).toBeNull();
    });

    it("reads every DOI form", () => {
        expect(bareDoi("https://doi.org/10.1000/X")).toBe("10.1000/X");
        expect(bareDoi("http://dx.doi.org/10.1000/x")).toBe("10.1000/x");
        expect(bareDoi("doi:10.1000/x")).toBe("10.1000/x");
        expect(bareDoi("10.1000/x")).toBe("10.1000/x");
        expect(bareDoi("")).toBeNull();
        expect(bareDoi(undefined)).toBeNull();
    });
});

describe("which works get a button", () => {
    it("a paywalled journal article with a DOI", () => {
        expect(isLibkeyWork(article())).toBe(true);
        expect(isLibkeyWork(article({ type: "review" }))).toBe(true);
        expect(isLibkeyWork(article({ type: "letter" }))).toBe(true);
    });

    it("not without a DOI, not when the publisher's copy is free, not outside journals", () => {
        expect(isLibkeyWork(article({ doi: null }))).toBe(false);
        expect(isLibkeyWork(article({ primary_location: { is_oa: true, source: { type: "journal" } } }))).toBe(false);
        expect(isLibkeyWork(article({ type: "preprint",
            primary_location: { is_oa: true, source: { type: "repository" } } }))).toBe(false);
        expect(isLibkeyWork(article({ type: "dataset",
            primary_location: { is_oa: false, source: { type: "repository" } } }))).toBe(false);
        expect(isLibkeyWork(article({ type: "dissertation" }))).toBe(false);
        expect(isLibkeyWork(article({ primary_location: null }))).toBe(false);
        expect(isLibkeyWork(null)).toBe(false);
    });
});

describe("which library wins", () => {
    const own = { id: 411, name: "Maastricht University", source: "own" };
    const browser = { id: 74, name: "University of Arizona" };
    it("the account's, else the browser's", () => {
        expect(chooseLibrary({ accountLibrary: own, browserLibrary: browser })).toEqual({ id: 411, name: "Maastricht University" });
        expect(chooseLibrary({ accountLibrary: null, browserLibrary: browser })).toEqual(browser);
        expect(chooseLibrary({ accountLibrary: null, browserLibrary: null })).toBeNull();
        expect(chooseLibrary({ accountLibrary: { id: "x", name: "" }, browserLibrary: browser })).toEqual(browser);
    });
});

describe("search", () => {
    const libraries = [
        { id: 500, name: "University of Liège" },
        { id: 411, name: "Maastricht University" },
        { id: 866, name: "Stanford University" },
        { id: 1, name: "Université de Montréal" },
    ];
    it("ignores accents and case", () => {
        expect(foldForSearch("Université de Liège")).toBe("universite de liege");
        expect(matchLibraries(libraries, "Liege").map((l) => l.id)).toEqual([500]);
        expect(matchLibraries(libraries, "maastricht").map((l) => l.id)).toEqual([411]);
        expect(matchLibraries(libraries, "montreal").map((l) => l.id)).toEqual([1]);
    });
    it("matches every word, in any order, names that start with the query first", () => {
        expect(matchLibraries(libraries, "university stanford").map((l) => l.id)).toEqual([866]);
        expect(matchLibraries(libraries, "univ").map((l) => l.id)).toEqual([500, 1, 411, 866]);
    });
    it("keeps letters of every script", () => {
        const tokyo = [{ id: 7, name: "東京大学" }, { id: 8, name: "Αριστοτέλειο Πανεπιστήμιο" }];
        expect(matchLibraries(tokyo, "東京").map((l) => l.id)).toEqual([7]);
        expect(matchLibraries(tokyo, "αριστοτελειο").map((l) => l.id)).toEqual([8]);
        expect(matchLibraries(tokyo, "東京", 1)).toHaveLength(1);
    });
    it("lists the first ones with an empty query", () => {
        expect(matchLibraries(libraries, "", 2)).toHaveLength(2);
    });
});

describe("the browser's own choice", () => {
    it("round-trips and clears 'not listed'", () => {
        const s = memoryStorage();
        writeNotListed(s, true);
        expect(readNotListed(s)).toBe(true);
        writeBrowserLibrary(s, { id: 411, name: "Maastricht University" });
        expect(readBrowserLibrary(s)).toEqual({ id: 411, name: "Maastricht University" });
        expect(readNotListed(s)).toBe(false);
        writeBrowserLibrary(s, null);
        expect(readBrowserLibrary(s)).toBeNull();
    });
    it("'not listed' fades after 30 days", () => {
        const s = memoryStorage();
        const day = 24 * 60 * 60 * 1000;
        writeNotListed(s, true, 0 + day);
        expect(readNotListed(s, 29 * day)).toBe(true);
        expect(readNotListed(s, 32 * day)).toBe(false);
    });
    it("survives storage that throws", () => {
        const broken = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("Quota"); },
            removeItem() { throw new Error("SecurityError"); } };
        expect(readBrowserLibrary(broken)).toBeNull();
        expect(readNotListed(broken)).toBe(false);
        expect(() => writeBrowserLibrary(broken, { id: 1, name: "x" })).not.toThrow();
        expect(() => writeNotListed(broken, true)).not.toThrow();
    });
    it("shrugs off junk", () => {
        expect(readBrowserLibrary(memoryStorage({ [BROWSER_LIBRARY_KEY]: "{oops" }))).toBeNull();
        expect(readBrowserLibrary(memoryStorage({ [BROWSER_LIBRARY_KEY]: '{"id":"x"}' }))).toBeNull();
        expect(readBrowserLibrary(null)).toBeNull();
    });
});

describe("store getters", () => {
    const g = libkeyStore.getters;
    function getters(state, rootState) {
        const out = {};
        out.signedIn = g.signedIn(state, out, rootState);
        out.enabled = g.enabled(state, out, rootState);
        out.library = g.library(state, out, rootState);
        return out;
    }
    const base = () => ({ ...libkeyStore.state(), browserLibrary: { id: 74, name: "University of Arizona" } });

    it("signed in: users-api's features.libkey decides, and the account's library wins", () => {
        const user = { id: "u1", features: { libkey: true },
            libkeyLibrary: { id: 1390, name: "Developer Test Library", source: "organization" } };
        expect(getters(base(), { user }).library).toEqual({ id: 1390, name: "Developer Test Library" });
        expect(getters(base(), { user: { ...user, libkeyLibrary: null } }).library.id).toBe(74);
        expect(getters(base(), { user: { ...user, features: {} } })).toMatchObject({ enabled: false, library: null });
    });

    it("signed out: GET /libkey decides, and only the browser's library counts", () => {
        const user = { id: "" };
        expect(getters(base(), { user })).toMatchObject({ signedIn: false, enabled: false, library: null });
        expect(getters({ ...base(), anonEnabled: true }, { user }).library.id).toBe(74);
    });

    it("the user store reads libkey_library from /users/me and logs out clean", () => {
        const s = { ...signedOutUser() };
        userStore.mutations.setFromApiResp(s, { id: "u1", features: { libkey: true }, libkey_library_id: 411,
            libkey_library: { id: 411, name: "Maastricht University", source: "own" } });
        expect(s.libkeyLibrary.name).toBe("Maastricht University");
        expect(s.libkeyOwnLibraryId).toBe(411);
        expect(signedOutUser()).toMatchObject({ libkeyLibrary: null, libkeyOwnLibraryId: null });
    });
});

describe("who costs users-api a request", () => {
    function run(rootState) {
        const commits = [];
        const getters = { signedIn: !!rootState.user.id };
        axios.get.mockClear();
        return libkeyStore.actions.checkStatus({ commit: (...a) => commits.push(a), getters, rootState })
            .then(() => ({ commits, asked: axios.get.mock.calls.length }));
    }

    it("nobody signed out, until launch", async () => {
        const { commits, asked } = await run({ user: { id: "" } });
        expect(asked).toBe(0);
        expect(commits).toContainEqual(["setStatus", { anonEnabled: false, browserLibrary: null }]);
    });

    it("no signed-in reader without the feature, nor one whose account has a library", async () => {
        expect((await run({ user: { id: "u1", features: {} } })).asked).toBe(0);
        expect((await run({ user: { id: "u1", features: { libkey: true },
            libkeyLibrary: { id: 411, name: "Maastricht University" } } })).asked).toBe(0);
    });

    it("reset forgets everything", () => {
        const state = { ...libkeyStore.state(), initialized: true, anonEnabled: true, notListed: true,
            browserLibrary: { id: 1390, name: "Developer Test Library" }, libraries: [] };
        libkeyStore.mutations.reset(state);
        expect(state).toEqual(libkeyStore.state());
    });
});

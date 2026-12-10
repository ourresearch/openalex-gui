// oxjob #1689: Nuxt 4.5 brings vue-router 5, which deprecates the next() callback
// in navigation guards. The guards now return their result; this runs each one
// through a real vue-router 5 router (memory history) to show the outcome is the
// same as before.
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import fs from "fs";
import path from "path";
import { createRouter, createMemoryHistory } from "vue-router";

// The router module imports these views eagerly; vitest has no .vue compiler.
const stub = { render: () => null };
vi.mock("@/views/HomeV2.vue", () => ({ default: stub }));
vi.mock("@/views/Serp.vue", () => ({ default: stub }));
vi.mock("@/views/EntityPage.vue", () => ({ default: stub }));
vi.mock("@/views/Login.vue", () => ({ default: stub }));
vi.mock("@/views/OAuthConsent.vue", () => ({ default: stub }));
vi.mock("@/views/Signup.vue", () => ({ default: stub }));
vi.mock("@/components/User/UserMagicToken.vue", () => ({ default: stub }));
vi.mock("@/components/User/UserVerifyEmail.vue", () => ({ default: stub }));
vi.mock("@/views/PageNotFound.vue", () => ({ default: stub }));
// Lazy ones the redirects below land on.
vi.mock("@/views/Settings/SettingsBase.vue", () => ({ default: stub }));
vi.mock("@/views/Me/MeProfile.vue", () => ({ default: stub }));
vi.mock("@/views/Settings/SettingsOrgUsage.vue", () => ({ default: stub }));
// The external-id guard (ZD 3515, oxjob #1092) looks the record up through the API.
const { apiGet } = vi.hoisted(() => ({
  apiGet: vi.fn(async (path) => {
    if (path === "authors/orcid:0000-0002-7680-4721") return { id: "https://openalex.org/A5079349474" };
    if (path === "clinical-trials/NCT01131676") return { id: "https://openalex.org/R12" };
    throw Object.assign(new Error("not found"), { response: { status: 404 } });
  }),
}));
vi.mock("@/api", () => ({ api: { get: apiGet } }));

const { routes, scrollBehavior, installGuards, setAppRouter } = await import("@/router/index.js");
const { sanitizeRedirectPath } = await import("@/util");
const { setFeatureFlagSource, CLINICAL_TRIALS_FLAG } = await import("@/featureFlags");

function fakeStore({ userId = null, isAdmin = false, orgRole = null } = {}) {
  return {
    getters: {
      "user/userLive": !!userId,
      "user/userId": userId,
      "user/isAdmin": isAdmin,
      "user/isOrgOwner": orgRole === "owner",
      "user/hasSiteWideAccess": isAdmin,
    },
    state: { user: { organizationRole: orgRole } },
    dispatch: vi.fn(),
    commit: vi.fn(),
  };
}

let router;
async function go(to, store = fakeStore()) {
  router = createRouter({ history: createMemoryHistory(), routes, scrollBehavior });
  installGuards(router, store);
  setAppRouter(router);
  await router.push(to);
  return router.currentRoute.value;
}

// Nuxt's router plugin: the first navigation runs before our global guards are
// installed, then Nuxt replays the first URL with force: true on the same route
// record (pages/runtime/plugins/router.js). Fixups must survive that replay.
async function nuxtFreshLoad(url) {
  router = createRouter({ history: createMemoryHistory(), routes, scrollBehavior });
  setAppRouter(router);
  await router.push(url);
  installGuards(router, fakeStore());
  const initial = router.currentRoute.value.fullPath === url ? { ...router.currentRoute.value } : router.resolve(url);
  delete initial.name;
  await router.replace({ ...initial, force: true });
  return router.currentRoute.value;
}

describe("navigation guards on vue-router 5", () => {
  beforeEach(() => vi.spyOn(console, "log").mockImplementation(() => {}));

  it("legacy ?v2 becomes data-version=2", async () => {
    const r = await go("/works?v2&search=kelp");
    expect(r.name).toBe("Serp");
    expect(r.query).toEqual({ search: "kelp", "data-version": "2" });
  });

  it("an /:entityType?oql= link moves to /q, keeping the query", async () => {
    const r = await go("/authors?oql=works%20where%20x&mode=1");
    expect(r.name).toBe("OqlQuery");
    expect(r.path).toBe("/q");
    expect(r.query).toEqual({ oql: "works where x", mode: "1" });
  });

  it("a single filter=<x>.search: clause becomes the top-level search param", async () => {
    const r = await go("/works?filter=title.search:kelp&page=2");
    expect(r.name).toBe("Serp");
    expect(r.query.filter).toBeUndefined();
    expect(r.query.page).toBe("2");
    expect(Object.values(r.query)).toContain("kelp");
  });

  it("a namespaced entity id is normalized to the canonical route", async () => {
    const r = await go("/keywords/keywords%2Fkelp?tab=works");
    expect(r.name).toBe("EntityPage");
    expect(r.params).toEqual({ entityType: "keywords", entityId: "kelp" });
    expect(r.query).toEqual({ tab: "works" });
  });

  it("an external id in a record URL goes to the record's OpenAlex id (ZD 3515)", async () => {
    const r = await go("/authors/orcid:0000-0002-7680-4721?tab=awards");
    expect(r.name).toBe("EntityPage");
    expect(r.params).toEqual({ entityType: "authors", entityId: "A5079349474" });
    expect(r.query).toEqual({ tab: "awards" });
  });

  it("an external id the API doesn't know stays put (the page shows not found)", async () => {
    const r = await go("/authors/orcid:0000-0000-0000-0000");
    expect(r.name).toBe("EntityPage");
    expect(r.params.entityId).toBe("orcid:0000-0000-0000-0000");
  });

  it("an OpenAlex id makes no lookup", async () => {
    apiGet.mockClear();
    expect((await go("/authors/A5079349474")).params.entityId).toBe("A5079349474");
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("location pages still get entityType set by their guard", async () => {
    const r = await go("/locations/doi.org%2F10.1234%2Fabc");
    expect(r.name).toBe("LocationPage");
    expect(r.params.entityType).toBe("locations");
  });


  it("on a Nuxt fresh load, location pages keep entityType (else 'Page not found')", async () => {
    const r = await nuxtFreshLoad("/locations/doi.org%2F10.7717%2Fpeerj.4375");
    expect(r.params).toEqual({ entityType: "locations", entityId: "doi.org/10.7717/peerj.4375" });
  });

  it("on a Nuxt fresh load, a namespaced id is still normalized", async () => {
    const r = await nuxtFreshLoad("/keywords/keywords%2Fkelp");
    expect(r.params).toEqual({ entityType: "keywords", entityId: "kelp" });
  });

  it("on a Nuxt fresh load, global guards apply (v2, auth)", async () => {
    expect((await nuxtFreshLoad("/works?v2")).query).toEqual({ "data-version": "2" });
    expect((await nuxtFreshLoad("/oauth/consent")).name).toBe("Login");
  });

  it("requiresAuth sends a logged-out visitor to /login with the way back", async () => {
    const r = await go("/oauth/consent?client_id=x");
    expect(r.name).toBe("Login");
    expect(r.query).toEqual({ redirect: "/oauth/consent?client_id=x" });
  });

  it("requiresAdmin sends a non-admin home", async () => {
    const r = await go("/nl/map", fakeStore({ userId: "user-1" }));
    expect(r.name).toBe("Home");
  });

  it("requiresOrgOwner sends a member to settings-profile; an owner gets in", async () => {
    expect((await go("/settings/org-api", fakeStore({ userId: "user-1", orgRole: "member" }))).name).toBe("settings-profile");
    expect((await go("/settings/org-api", fakeStore({ userId: "user-1", orgRole: "owner" }))).name).toBe("settings-org-api");
  });

  it("ordinary pages pass straight through", async () => {
    expect((await go("/works?search=kelp")).fullPath).toBe("/works?search=kelp");
    expect((await go("/login")).name).toBe("Login");
    expect((await go("/no/such/page")).name).toBe("PageNotFound");
  });
});

// The MCP sign-in (OAuth consent, oxjob #1266): a logged-out visitor lands on
// /oauth/consent from the MCP server, is sent to /login with the way back, gets a
// magic link by email (users-api puts `redirect` in the link), and comes back to
// the consent page, which must read exactly the query it was first given. Nuxt
// re-spells the first URL (vue-router's encoding instead of the visitor's), so the
// `redirect` value is decoded one level further than on master; the round trip
// must still land on the same query, character for character.
// Clinical trials stay hidden until launch (oxjob #3263): with the flag off every trial URL
// is the 404 page at the URL asked for, with no lookup and no redirect that names the entity.
describe("clinical trials behind their flag", () => {
  let flagOn = false;
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    flagOn = false;
    setFeatureFlagSource(() => ({ [CLINICAL_TRIALS_FLAG]: flagOn }));
    apiGet.mockClear();
  });
  afterAll(() => {
    setFeatureFlagSource(null);
    vi.restoreAllMocks();
  });

  it.each([
    "/clinical-trials",
    "/clinical-trials?filter=display_name.search:covid",
    "/clinical-trials/R12",
    "/clinical-trials/NCT01131676",
    "/R12",
  ])("flag off: %s is the 404 page, unredirected, with no lookup", async (url) => {
    const r = await go(url);
    expect(r.name).toBe("PageNotFound");
    expect(r.path).toBe(url.split("?")[0]);
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("flag on: search, record, shortcut and registry-number pages open", async () => {
    flagOn = true;
    expect((await go("/clinical-trials")).name).toBe("Serp");
    expect((await go("/clinical-trials/R12")).params).toEqual({ entityType: "clinical-trials", entityId: "R12" });
    expect((await go("/R12")).params).toEqual({ entityType: "clinical-trials", entityId: "R12" });
    const r = await go("/clinical-trials/NCT01131676?tab=sites");
    expect(r.params).toEqual({ entityType: "clinical-trials", entityId: "R12" });
    expect(r.query).toEqual({ tab: "sites" });
  });

  it("other entities are untouched by the flag", async () => {
    expect((await go("/W2146264128")).params).toEqual({ entityType: "works", entityId: "W2146264128" });
    expect((await go("/works")).name).toBe("Serp");
  });
});

describe("MCP login round trip through /login and the magic link", () => {
  const RETURN = "https://mcp.openalex.org/oauth/callback?state=a+b%2Bc&x=1&y=two words&z=%23frag&u=caf\u00e9&p=100%25";
  const cases = {
    "encoded the usual way": `/oauth/consent?request=req_123&return=${encodeURIComponent(RETURN)}&client=Claude`,
    "spaces as %20, plus literal": "/oauth/consent?request=a%20b%2Bc&return=https%3A%2F%2Fexample.com%2Fcb&client=Claude%20Desktop",
    "spaces as +": "/oauth/consent?request=a+b&return=https://example.com/cb?k=v&client=ChatGPT",
  };
  it.each(Object.entries(cases))("%s", async (_label, url) => {
    // What the consent page would read on master (vue-router parses the URL as typed).
    const expected = createRouter({ history: createMemoryHistory(), routes }).resolve(url).query;

    // 1. Fresh load, logged out: Nuxt's replay, then the requiresAuth bounce.
    const atLogin = await nuxtFreshLoad(url);
    expect(atLogin.name).toBe("Login");
    const redirect = sanitizeRedirectPath(atLogin.query.redirect, null);
    expect(redirect).toBeTruthy();

    // 2. The magic link carries `redirect` as a query parameter; the token page reads it back.
    const linkPath = `/login/magic-token/tok123?redirect=${encodeURIComponent(redirect)}`;
    const atToken = router.resolve(linkPath);
    expect(atToken.name).toBe("Magic-token");
    const back = sanitizeRedirectPath(atToken.query.redirect, "/");

    // 3. Logged in now: back to the consent page with the same query.
    const r = await go(back, fakeStore({ userId: "user-1" }));
    expect(r.name).toBe("OAuthConsent");
    expect(r.query).toEqual(expected);
  });
});

describe("no guard uses the deprecated next() callback", () => {
  it("router/index.js guards take (to) and return their result", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../router/index.js"), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/\(\s*to\s*,\s*from\s*,\s*next\s*\)/);
    expect(src).not.toMatch(/\bnext\(/);
  });
});

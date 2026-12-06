// oxjob #3033: grant curation ships dark. Its routes open only with users-api's features.grant_curation, the funder
// portal only for a funder curator (or staff), and the user store reads the flag and funder ids from /users/me.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRouter, createMemoryHistory } from "vue-router";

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
vi.mock("@/views/Settings/SettingsBase.vue", () => ({ default: stub }));
vi.mock("@/views/Me/MeProfile.vue", () => ({ default: stub }));
vi.mock("@/views/Settings/SettingsGrants.vue", () => ({ default: stub }));
vi.mock("@/views/Settings/Funder/FunderView.vue", () => ({ default: stub }));
vi.mock("@/views/Settings/Funder/FunderRecord.vue", () => ({ default: stub }));
vi.mock("@/api", () => ({ api: { get: vi.fn() } }));

const { routes, scrollBehavior, installGuards, setAppRouter } = await import("@/router/index.js");

function fakeStore({ grant = false, funderCurator = false, staff = false } = {}) {
  return {
    getters: {
      "user/userLive": true, "user/userId": "u1", "user/isAdmin": staff, "user/isOrgOwner": false,
      "user/hasSiteWideAccess": staff, "user/grantCurationEnabled": grant, "user/isFunderCurator": funderCurator,
    },
    state: { user: { organizationRole: funderCurator ? "curator" : null } },
    dispatch: vi.fn(), commit: vi.fn(),
  };
}
async function go(to, store) {
  const router = createRouter({ history: createMemoryHistory(), routes, scrollBehavior });
  installGuards(router, store);
  setAppRouter(router);
  await router.push(to);
  return router.currentRoute.value;
}

describe("grant curation beta gate (oxjob #3033)", () => {
  beforeEach(() => vi.spyOn(console, "log").mockImplementation(() => {}));

  it("grant reporting needs the feature", async () => {
    expect((await go("/settings/grants", fakeStore())).name).toBe("settings-profile");
    expect((await go("/settings/grants", fakeStore({ grant: true }))).name).toBe("settings-grants");
  });
  it("the funder portal needs the feature and a funder curator or staff", async () => {
    expect((await go("/settings/funder-view", fakeStore({ grant: true }))).name).toBe("settings-profile");
    expect((await go("/settings/funder-view", fakeStore({ funderCurator: true }))).name).toBe("settings-profile");
    expect((await go("/settings/funder-view", fakeStore({ grant: true, funderCurator: true }))).name).toBe("settings-funder-view");
    expect((await go("/settings/funder-record", fakeStore({ grant: true, staff: true }))).name).toBe("settings-funder-record");
  });
  it("/funders/F…/view is the funder view's short link", async () => {
    const r = await go("/funders/F123/view", fakeStore({ grant: true, funderCurator: true }));
    expect(r.name).toBe("settings-funder-view");
    expect(r.query.funder).toBe("F123");
  });
});

describe("user store reads the gate from /users/me", async () => {
  const userStore = (await import("@/store/user.store.js")).default;
  const state = () => userStore.state();
  it("features and funder ids, in either shape", () => {
    const s = state();
    userStore.mutations.setFromApiResp(s, { id: "u1", features: { grant_curation: true }, organization_role: "curator",
      organization: { funder_ids: ["F1", "https://openalex.org/F2"] } });
    expect(s.features.grant_curation).toBe(true);
    expect(s.organizationFunderIds).toEqual(["https://openalex.org/F1", "https://openalex.org/F2"]);
    const getters = {};
    getters.grantCurationEnabled = userStore.getters.grantCurationEnabled(s);
    expect(userStore.getters.isFunderCurator(s, getters)).toBe(true);
    userStore.mutations.setFromApiResp(s, { id: "u1", organization_funder_ids: ["F9"] });
    expect(s.features).toEqual({});
    expect(s.organizationFunderIds).toEqual(["https://openalex.org/F9"]);
  });
  it("an older /users/me without the fields leaves everything off", () => {
    const s = state();
    userStore.mutations.setFromApiResp(s, { id: "u1", organization_role: "owner" });
    expect(userStore.getters.grantCurationEnabled(s)).toBe(false);
    expect(userStore.getters.isFunderCurator(s, { grantCurationEnabled: false })).toBe(false);
  });
});

// oxjob #2002: the website's four request states, one test per unplanned combination
// #1999 found (its EXPLORE.md, Area 4 items 2, 4, 7, 8).
import { describe, it, expect, vi } from "vitest";

// url.js (for the router's own arrival rewrite) needs a router and a store, not Nuxt's.
vi.hoisted(() => {
  globalThis.window = globalThis.window || { addEventListener: () => {}, location: { href: "", origin: "" } };
});
vi.mock("@/router", () => ({ default: { currentRoute: { value: { query: {}, params: {} } }, push: () => Promise.resolve() } }));
vi.mock("@/store", () => ({ default: { state: {}, getters: {} } }));

import {
  initialGroupsRequest, needsGroupsFetch, beginGroupsRequest, settleGroupsRequest,
} from "@/groupsRequestState";
import { classifyRequestError, refusalText, refusalReason, withRefusalPolicy } from "@/requestRefusal";
import { savedSearchIdState, searchQueryKey, savedSearchQueryKey } from "@/savedSearchIdentity";
import { inboundRunParams } from "@/store/query.store";
import { url } from "@/url";

// An axios-shaped HTTP error.
const httpError = (status, data = {}, headers = {}) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data, headers }, request: {},
  });

describe("facet counts: are these for the current query? (groupsRequestState)", () => {
  const rowsA = [{ value: "a", count: 3 }];
  const rowsB = [{ value: "b", count: 5 }];

  it("a failed re-fetch drops the previous query's counts and says error", () => {
    let s = beginGroupsRequest(initialGroupsRequest(), "A");
    s = settleGroupsRequest(s, s.seq, { groups: rowsA });
    s = beginGroupsRequest(s, "B");
    expect(s.groups).toEqual(rowsA); // #563: old rows stay on screen while B loads
    s = settleGroupsRequest(s, s.seq, { error: httpError(504) });
    expect(s.status).toBe("error");
    expect(s.forSignature).toBe("B");
    expect(s.groups).toEqual([]);
  });

  it("a failed first load is an error, not 'no values'", () => {
    let s = beginGroupsRequest(initialGroupsRequest(), "A");
    s = settleGroupsRequest(s, s.seq, { error: httpError(504) });
    expect(s.status).toBe("error");
    let empty = beginGroupsRequest(initialGroupsRequest(), "A");
    empty = settleGroupsRequest(empty, empty.seq, { groups: [] });
    expect(empty.status).toBe("ready");
  });

  it("an older request answering last is dropped", () => {
    let s = beginGroupsRequest(initialGroupsRequest(), "A");
    const seqA = s.seq;
    s = beginGroupsRequest(s, "B");
    const seqB = s.seq;
    s = settleGroupsRequest(s, seqB, { groups: rowsB });
    s = settleGroupsRequest(s, seqA, { groups: rowsA });
    expect(s.groups).toEqual(rowsB);
    expect(s.forSignature).toBe("B");
    // ...and an older request's failure can't wipe the newer counts either
    s = settleGroupsRequest(s, seqA, { error: httpError(504) });
    expect(s.status).toBe("ready");
  });

  it("fetches each query once, but a failed one may be asked again", () => {
    let s = beginGroupsRequest(initialGroupsRequest(), "A");
    expect(needsGroupsFetch(s, "A")).toBe(false); // in flight
    s = settleGroupsRequest(s, s.seq, { groups: rowsA });
    expect(needsGroupsFetch(s, "A")).toBe(false); // shown
    expect(needsGroupsFetch(s, "B")).toBe(true);
    s = beginGroupsRequest(s, "B");
    s = settleGroupsRequest(s, s.seq, { error: httpError(504) });
    expect(needsGroupsFetch(s, "B")).toBe(true); // Try again
  });
});

describe("why was this request refused? (requestRefusal)", () => {
  it("a plan gate is named as such, whatever its status, never as a rate limit", () => {
    const gate = { error: "Plan upgrade required", message: 'OQL that filters or sorts by "created_date" is for Member+ plans.' };
    expect(classifyRequestError(httpError(429, gate)).kind).toBe("plan_gate");
    expect(classifyRequestError(httpError(403, gate)).kind).toBe("plan_gate");
    expect(refusalText(httpError(429, gate))).toBe(gate.message);
  });

  it("a short throttle, the daily budget and other rate limits are told apart", () => {
    expect(classifyRequestError(httpError(429, { retryAfter: 1 })).kind).toBe("throttle");
    expect(classifyRequestError(httpError(429, { message: "Insufficient budget. This request costs $0.001..." }, { "retry-after": "40000" })).kind).toBe("daily_limit");
    expect(classifyRequestError(httpError(429, {}, {})).kind).toBe("daily_limit");
    expect(classifyRequestError(httpError(429, { message: "Anonymous search is temporarily rate-limited..." }, { "retry-after": "30" })).kind).toBe("rate_limited");
  });

  it("people see the API's words, never 'Request failed with status code 429/504'", () => {
    const timeout = httpError(504, { error: "Gateway timeout", message: "Your query took too long and was stopped before completing." });
    expect(refusalText(timeout)).toBe("Your query took too long and was stopped before completing.");
    expect(refusalText(httpError(504, "<html>bad gateway</html>"))).toBe("The query took too long and was stopped. Try narrowing it.");
    expect(refusalText(httpError(429, {}))).toMatch(/today's free budget/);
    expect(refusalText(httpError(500, {}))).toBe("Something went wrong (error 500). Please try again.");
    for (const e of [timeout, httpError(429, {}), httpError(500, {}), httpError(502, null)]) {
      expect(refusalText(e)).not.toMatch(/status code/);
    }
  });

  it("a pipeline limit reads as its message plus its fix; a parse error as its first validation error", () => {
    const limit = { error: "too_many_groups", message: "Splitting by author gives about 100,964,546 groups here.", fix: "Narrow the starting set." };
    expect(refusalText(httpError(400, limit))).toBe(`${limit.message} Fix: ${limit.fix}`);
    const parse = { message: "Invalid query", validation: { errors: [{ message: "Unknown field 'titel' at 12" }] } };
    expect(refusalText(httpError(400, parse))).toBe("Unknown field 'titel' at 12");
  });

  it("our own cancels and a page unload are aborts; a client timeout is a timeout; no answer is network", () => {
    expect(classifyRequestError(Object.assign(new Error("canceled"), { code: "ERR_CANCELED" })).kind).toBe("aborted");
    expect(classifyRequestError(Object.assign(new Error("Request aborted"), { code: "ECONNABORTED", request: {} })).kind).toBe("aborted");
    expect(classifyRequestError(Object.assign(new Error("timeout of 30000ms exceeded"), { code: "ECONNABORTED", request: {} })).kind).toBe("timeout");
    expect(classifyRequestError(Object.assign(new Error("Network Error"), { code: "ERR_NETWORK", request: {} })).kind).toBe("network");
  });

  it("a throw from our own code before sending keeps its message (#228)", () => {
    expect(refusalText(new Error("no facetConfig found for is_oa"))).toBe("no facetConfig found for is_oa");
  });
});

describe("a facet card's reason (refusalReason)", () => {
  it("names a refusal a retry can't fix, and offers no Try again for it", () => {
    expect(refusalReason(httpError(429, { error: "Plan upgrade required", message: "..." }))).toEqual({ short: "this query needs a paid plan", canRetry: false });
    expect(refusalReason(httpError(429, { message: "Insufficient budget. ..." }))).toEqual({ short: "today's budget is used up", canRetry: false });
  });
  it("a timeout says only 'couldn't load', never the API's 'narrow your search', and can be retried", () => {
    expect(refusalReason(httpError(504, { message: "This usually means a very broad search" }))).toEqual({ short: null, canRetry: true });
  });
});

describe("one refusal policy for GET and the OQL POSTs (withRefusalPolicy)", () => {
  const noWait = () => Promise.resolve();

  it("waits out a short throttle and retries", async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(httpError(429, { retryAfter: 1 }))
      .mockResolvedValueOnce({ data: "ok" });
    await expect(withRefusalPolicy(send, { wait: noWait })).resolves.toEqual({ data: "ok" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("gives up after three resends: the refusal is shown", async () => {
    const send = vi.fn().mockRejectedValue(httpError(429, { retryAfter: 1 }));
    await expect(withRefusalPolicy(send, { wait: noWait })).rejects.toMatchObject({ response: { status: 429 } });
    expect(send).toHaveBeenCalledTimes(4);
  });

  // oxjob #4036: the results list and five side panels of one long Boolean search, sent together
  // to a gate that lets one through every 200 ms and tells the rest to come back in 1 s.
  it("a results page past the per-second limit loads whole, its results list first", async () => {
    vi.useFakeTimers();
    try {
      let last = -Infinity; const answered = [];
      const request = (name, first) => withRefusalPolicy(async () => {
        if (Date.now() - last < 200) throw httpError(429, { reason: "broad_boolean_query", perSecondLimit: 2, retryAfter: 1, message: "Your query uses 12 boolean operators" });
        last = Date.now(); answered.push(name);
        return name;
      }, { first });
      const page = Promise.all([request("panel 1"), request("panel 2"), request("results", true), request("panel 3"), request("panel 4"), request("panel 5")]);
      const started = Date.now();
      await vi.runAllTimersAsync();
      await expect(page).resolves.toHaveLength(6);
      expect(answered).toEqual(["panel 1", "results", "panel 2", "panel 3", "panel 4", "panel 5"]);
      expect(last - started).toBe(2500);   // one every half second, the rate the API states
    } finally {
      vi.useRealTimers();
    }
  });

  it("a signed-out visitor whose budget is spent gets the credit dialog; a signed-in one doesn't", async () => {
    const spent = httpError(429, { message: "Insufficient budget. ..." }, { "retry-after": "40000" });
    const dialog = vi.fn();
    await expect(withRefusalPolicy(() => Promise.reject(spent), { isSignedIn: () => false, onDailyLimitSignedOut: dialog })).rejects.toBe(spent);
    expect(dialog).toHaveBeenCalledTimes(1);
    await expect(withRefusalPolicy(() => Promise.reject(spent), { isSignedIn: () => true, onDailyLimitSignedOut: dialog })).rejects.toBe(spent);
    expect(dialog).toHaveBeenCalledTimes(1);
  });

  it("a plan gate never opens the 'today's free limit' dialog", async () => {
    const gate = httpError(429, { error: "Plan upgrade required", message: "..." });
    const dialog = vi.fn();
    await expect(withRefusalPolicy(() => Promise.reject(gate), { isSignedIn: () => false, onDailyLimitSignedOut: dialog })).rejects.toBe(gate);
    expect(dialog).not.toHaveBeenCalled();
  });

  // oxjob #3423: a new visitor's first search can leave before the website token arrives.
  const searchPaused = (status = 429) => httpError(status, {
    message: "Anonymous search is temporarily rate-limited while the search cluster is under elevated load.", retryAfter: 35,
  }, { "retry-after": "35" });

  it("a search refused for lack of the website token is sent once more when the token arrives", async () => {
    for (const status of [429, 503]) {
      const waitForWebsiteToken = vi.fn().mockResolvedValue("tok");
      const send = vi.fn().mockRejectedValueOnce(searchPaused(status)).mockResolvedValueOnce({ data: "ok" });
      await expect(withRefusalPolicy(send, { wait: noWait, waitForWebsiteToken })).resolves.toEqual({ data: "ok" });
      expect(send).toHaveBeenCalledTimes(2);
    }
  });

  it("no token, or refused again with one: the refusal is shown, after one wait at most", async () => {
    for (const [token, sends] of [[null, 1], ["tok", 2]]) {
      const waitForWebsiteToken = vi.fn().mockResolvedValue(token);
      const send = vi.fn().mockRejectedValue(searchPaused());
      await expect(withRefusalPolicy(send, { wait: noWait, waitForWebsiteToken })).rejects.toMatchObject({ response: { status: 429 } });
      expect(send).toHaveBeenCalledTimes(sends);
      expect(waitForWebsiteToken).toHaveBeenCalledTimes(1);
    }
  });

  it("no other refusal waits for the token", async () => {
    for (const e of [httpError(429, { message: "Insufficient budget. ..." }), httpError(429, { message: "Too many broad searches" }), httpError(503), httpError(400, { message: "Invalid filter" })]) {
      const waitForWebsiteToken = vi.fn().mockResolvedValue("tok");
      await expect(withRefusalPolicy(() => Promise.reject(e), { wait: noWait, isSignedIn: () => true, waitForWebsiteToken })).rejects.toBe(e);
      expect(waitForWebsiteToken).not.toHaveBeenCalled();
    }
  });

  // oxjob #1923: the collection import sends many lookups in a row and opts in to more tries.
  const networkError = () => Object.assign(new Error("Network Error"), { request: {} });

  it("without retries, a network error or a 503 is thrown at once (unchanged)", async () => {
    const send = vi.fn().mockRejectedValue(networkError());
    await expect(withRefusalPolicy(send, { wait: noWait })).rejects.toThrow("Network Error");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retries: 3 waits out transient refusals, backing off 1, 2, 4 s when there is no Retry-After", async () => {
    const wait = vi.fn(() => Promise.resolve());
    const send = vi.fn()
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(httpError(503))
      .mockRejectedValueOnce(httpError(429, { message: "Too many concurrent requests" }))
      .mockResolvedValueOnce({ data: "ok" });
    await expect(withRefusalPolicy(send, { wait, retries: 3 })).resolves.toEqual({ data: "ok" });
    expect(wait.mock.calls.map(c => c[0])).toEqual([1000, 2000, 4000]);
  });

  it("retries: 3 waits Retry-After on a per-second limit, and gives up after 4 tries", async () => {
    const wait = vi.fn(() => Promise.resolve());
    const send = vi.fn().mockRejectedValue(httpError(429, { message: "Rate limit exceeded: 10 requests per second.", retryAfter: 1 }));
    await expect(withRefusalPolicy(send, { wait, retries: 3 })).rejects.toMatchObject({ response: { status: 429 } });
    expect(send).toHaveBeenCalledTimes(4);
    expect(wait.mock.calls.map(c => c[0])).toEqual([1000, 1000, 1000]);
  });

  it("retries never retry a spent budget, a plan gate or a bad query", async () => {
    for (const e of [
      httpError(429, { message: "Insufficient budget. ..." }, { "retry-after": "40000" }),
      httpError(429, { error: "Plan upgrade required", message: "..." }),
      httpError(400, { message: "Invalid filter" }),
    ]) {
      const send = vi.fn().mockRejectedValue(e);
      await expect(withRefusalPolicy(send, { wait: noWait, retries: 3 })).rejects.toBe(e);
      expect(send).toHaveBeenCalledTimes(1);
    }
  });
});

describe("which saved search is this page? (savedSearchIdentity)", () => {
  const oqlUrl = "https://openalex.org/q?oql=works%20where%20title%20has%20frogs&id=ss-1";
  const classicUrl = "https://openalex.org/works?filter=title.search:frogs&id=ss-2";
  const list = [
    { id: "ss-1", search_url: oqlUrl, has_alert: true },
    { id: "ss-2", search_url: classicUrl, has_alert: true },
  ];
  const state = (over) => savedSearchIdState({
    queryId: "ss-1", signedIn: true, loaded: true, savedSearches: list,
    path: "/q", query: { oql: "works where title has frogs", id: "ss-1" }, ...over,
  });

  it("a signed-out visitor's ?id= is ignored, not dropped: the link opens its results", () => {
    expect(state({ signedIn: false })).toBe("none");
  });

  it("an id is judged only once the list is in", () => {
    expect(state({ loaded: false })).toBe("loading");
  });

  it("an id that isn't theirs is unknown (dropped from the URL)", () => {
    expect(state({ queryId: "ss-9", query: { oql: "works where title has frogs", id: "ss-9" } })).toBe("unknown");
  });

  it("the stored query on its own page is saved, whatever the paging or view params", () => {
    expect(state()).toBe("saved");
    expect(state({ query: { oql: "works where title has frogs", id: "ss-1", page: "3", per_page: "100", view: "table" } })).toBe("saved");
    // The URL writer collapses OQL's pretty-print newlines; the stored link may still have them.
    expect(state({ query: { oql: "works where\n  title has frogs", id: "ss-1" } })).toBe("saved");
  });

  it("an old-format search whose filters were edited (id kept) is no longer 'saved'", () => {
    const classic = { queryId: "ss-2", path: "/works" };
    expect(state({ ...classic, query: { filter: "title.search:frogs", id: "ss-2", page: "1" } })).toBe("saved");
    expect(state({ ...classic, query: { filter: "title.search:frogs,is_oa:true", id: "ss-2", page: "1" } })).toBe("edited");
    expect(state({ ...classic, path: "/authors", query: { filter: "title.search:frogs", id: "ss-2" } })).toBe("edited");
  });

  it("an old link the router rewrites on arrival is still 'saved' (live 3 Nov: filter=title.search:x -> search.title=x)", () => {
    const old = [{ id: "ss-3", search_url: "https://openalex.org/works?filter=title.search:frogs&id=ss-3" }];
    const arrived = { queryId: "ss-3", savedSearches: old, path: "/works", query: { id: "ss-3", "search.title": "frogs" } };
    expect(state({ ...arrived, arrivalQuery: url.filterSearchRedirectQuery })).toBe("saved");
    expect(state({ ...arrived, query: { id: "ss-3", "search.title": "toads" }, arrivalQuery: url.filterSearchRedirectQuery })).toBe("edited");
  });

  it("an OQL page names its entity in the OQL, so its path doesn't matter", () => {
    expect(searchQueryKey("/q", { oql: "works where x" })).toBe(searchQueryKey("/works", { oql: "works where x" }));
    expect(savedSearchQueryKey("not a url at all")).not.toBeNull();
  });
});

describe("OQL page size on an inbound run (inboundRunParams)", () => {
  it("sends the page size the pager counts by, and no page", () => {
    expect(inboundRunParams("works where title has frogs", 100)).toEqual({ per_page: 100 });
  });
  it("sends nothing when no size was picked (the API's 25 is the pager's default too)", () => {
    expect(inboundRunParams("works where title has frogs", undefined)).toEqual({});
  });
  it("a quoted phrase that says 'similar to' isn't a semantic search", () => {
    expect(inboundRunParams('works where title has "similar to"', 100)).toEqual({ per_page: 100 });
  });
  it("holds a semantic search to the API's 50", () => {
    expect(inboundRunParams('works where title and abstract is similar to "frog decline"', 100)).toEqual({ per_page: 50 });
    expect(inboundRunParams('works where title and abstract is Similar  To "frogs"', 25)).toEqual({ per_page: 25 });
  });
});

// oxjob #4346: the login link page said "expired or already used" after any failed login call, a dropped connection
// included, so a good link looked spent.
import { describe, it, expect } from "vitest";
import { loginLinkRefused } from "@/components/User/loginLinkFailure";

const httpError = (status, data = {}) =>
  Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data }, request: {} });

describe("loginLinkRefused", () => {
  it("is true only when users-api turned the link down", () => {
    expect(loginLinkRefused(httpError(401, { message: "Login token has expired." }))).toBe(true);
    expect(loginLinkRefused(httpError(400, { message: "token parameter is required" }))).toBe(true);
  });

  it("is false when the call didn't go through: the link may still be good", () => {
    expect(loginLinkRefused(Object.assign(new Error("Network Error"), { code: "ERR_NETWORK", request: {} }))).toBe(false);
    expect(loginLinkRefused(Object.assign(new Error("timeout of 10000ms exceeded"), { code: "ECONNABORTED" }))).toBe(false);
    for (const status of [403, 429, 500, 502, 503, 504]) {
      expect(loginLinkRefused(httpError(status))).toBe(false);
    }
  });
});

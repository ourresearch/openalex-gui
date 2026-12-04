import { describe, it, expect } from "vitest";
import { oauthReturnUrlIsAllowed } from "@/oauthConsent";

describe("oauthReturnUrlIsAllowed (oxjob #1266)", () => {
    it("accepts our MCP deployments", () => {
        expect(oauthReturnUrlIsAllowed("https://mcp.openalex.org/oauth/callback")).toBe(true);
        expect(oauthReturnUrlIsAllowed("https://openalex-mcp-server.our-research.workers.dev/oauth/callback")).toBe(true);
        expect(oauthReturnUrlIsAllowed("https://openalex-mcp-server-production.our-research.workers.dev/oauth/callback")).toBe(true);
        expect(oauthReturnUrlIsAllowed("http://localhost:8788/oauth/callback")).toBe(true);
    });

    it("rejects anything else", () => {
        expect(oauthReturnUrlIsAllowed("https://evil.example/oauth/callback")).toBe(false);
        expect(oauthReturnUrlIsAllowed("https://mcp.openalex.org.evil.example/oauth/callback")).toBe(false);
        expect(oauthReturnUrlIsAllowed("https://mcp.openalex.org/somewhere-else")).toBe(false);
        expect(oauthReturnUrlIsAllowed("http://mcp.openalex.org/oauth/callback")).toBe(false);
        expect(oauthReturnUrlIsAllowed("https://user:pw@mcp.openalex.org/oauth/callback")).toBe(false);
        expect(oauthReturnUrlIsAllowed("javascript:alert(1)")).toBe(false);
        expect(oauthReturnUrlIsAllowed("/oauth/callback")).toBe(false);
        expect(oauthReturnUrlIsAllowed("")).toBe(false);
        expect(oauthReturnUrlIsAllowed(null)).toBe(false);
    });
});

describe("consent page request info (oxjob #2323)", async () => {
    const { oauthRequestInfoUrl, oauthDestination, oauthRequestInfoIsValid } = await import("@/oauthConsent");

    it("reads the request from the Worker that will receive the callback", () => {
        expect(oauthRequestInfoUrl("https://mcp.openalex.org/oauth/callback", "abc_DEF-123"))
            .toBe("https://mcp.openalex.org/oauth/request/abc_DEF-123");
        expect(oauthRequestInfoUrl("http://localhost:8788/oauth/callback", "x/../y"))
            .toBe("http://localhost:8788/oauth/request/x%2F..%2Fy");
        expect(oauthRequestInfoUrl("https://mcp.openalex.org/oauth/callback", "abc", 2))
            .toBe("https://mcp.openalex.org/oauth/request/abc?attempt=2");
    });

    it("names the web host the code goes to, with a warning unless verified", () => {
        expect(oauthDestination({ redirect_kind: "web", redirect_host: "attacker.example", verified: false }))
            .toEqual({ text: "attacker.example", warning: "Allow only if you trust attacker.example." });
        expect(oauthDestination({ redirect_kind: "web", redirect_host: "claude.ai", verified: true }))
            .toEqual({ text: "claude.ai", warning: null });
    });

    it("says an app on this computer for loopback and app schemes, always with the warning", () => {
        expect(oauthDestination({ redirect_kind: "loopback", redirect_host: "localhost:33418", verified: true }))
            .toEqual({ text: "an app on this computer (localhost:33418)", warning: "Allow only if you just started connecting an app on this computer yourself." });
        expect(oauthDestination({ redirect_kind: "app", redirect_scheme: "cursor", redirect_host: "anysphere.cursor-mcp" }).text)
            .toBe("the app on this computer that opens cursor://anysphere.cursor-mcp links");
        expect(oauthDestination({ redirect_kind: "app", redirect_scheme: "com.example.app", redirect_host: null }).text)
            .toBe("the app on this computer that opens com.example.app: links");
    });

    it("accepts only a well-formed answer with time left", () => {
        const ok = { client_name: "A", expires_in: 540 };
        expect(oauthRequestInfoIsValid({ ...ok, redirect_kind: "web", redirect_host: "a.example" })).toBe(true);
        expect(oauthRequestInfoIsValid({ ...ok, redirect_kind: "app", redirect_scheme: "cursor" })).toBe(true);
        expect(oauthRequestInfoIsValid({ ...ok, redirect_kind: "web" })).toBe(false);
        expect(oauthRequestInfoIsValid({ ...ok, redirect_kind: "app", redirect_host: "x" })).toBe(false);
        expect(oauthRequestInfoIsValid({ ...ok, client_name: "", redirect_kind: "loopback", redirect_host: "localhost:1" })).toBe(false);
        expect(oauthRequestInfoIsValid({ ...ok, redirect_kind: "ftp", redirect_host: "a" })).toBe(false);
        expect(oauthRequestInfoIsValid({ client_name: "A", expires_in: 0, redirect_kind: "web", redirect_host: "a.example" })).toBe(false);
        expect(oauthRequestInfoIsValid({ client_name: "A", redirect_kind: "web", redirect_host: "a.example" })).toBe(false);
        expect(oauthRequestInfoIsValid(null)).toBe(false);
    });
});

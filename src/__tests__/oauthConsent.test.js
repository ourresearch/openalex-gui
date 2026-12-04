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
    const { oauthRequestInfoUrl, oauthDestination } = await import("@/oauthConsent");

    it("reads the request from the Worker that will receive the callback", () => {
        expect(oauthRequestInfoUrl("https://mcp.openalex.org/oauth/callback", "abc_DEF-123"))
            .toBe("https://mcp.openalex.org/oauth/request/abc_DEF-123");
        expect(oauthRequestInfoUrl("http://localhost:8788/oauth/callback", "x/../y"))
            .toBe("http://localhost:8788/oauth/request/x%2F..%2Fy");
    });

    it("names the web host the code goes to, with a warning unless verified", () => {
        expect(oauthDestination({ redirect_kind: "web", redirect_host: "attacker.example", verified: false }))
            .toEqual({ text: "attacker.example", warning: "Allow only if you trust attacker.example." });
        expect(oauthDestination({ redirect_kind: "web", redirect_host: "claude.ai", verified: true }))
            .toEqual({ text: "claude.ai", warning: null });
    });

    it("says an app on this computer for loopback and app schemes", () => {
        expect(oauthDestination({ redirect_kind: "loopback", verified: true }).text).toBe("an app on this computer");
        expect(oauthDestination({ redirect_kind: "loopback", verified: false }).warning).toMatch(/just started/);
        expect(oauthDestination({ redirect_kind: "app", redirect_scheme: "cursor", verified: false }).text)
            .toBe("the app on this computer that opens cursor: links");
    });
});

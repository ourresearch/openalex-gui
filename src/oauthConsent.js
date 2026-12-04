// Which hosts the OAuth consent page (/oauth/consent) may send the browser back to
// (oxjob #1266). The MCP server passes its callback in `?return=`; that value comes
// from a URL anyone can craft, so only our own MCP Worker deployments are accepted.
// The consent code is useless without the Worker's shared secret, but there is no
// reason to let this page bounce anyone to an arbitrary site.
const ALLOWED_RETURN_HOSTS = [
    /^mcp\.openalex\.org$/,
    /^openalex-mcp-server(-[a-z0-9-]+)?\.our-research\.workers\.dev$/,
    /^localhost$/,
    /^127\.0\.0\.1$/,
];

export function oauthReturnUrlIsAllowed(raw) {
    if (typeof raw !== "string" || !raw || raw.length > 2048) return false;
    let u;
    try {
        u = new URL(raw);
    } catch {
        return false;
    }
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return false;
    if (u.username || u.password) return false;
    if (u.pathname !== "/oauth/callback") return false;
    return ALLOWED_RETURN_HOSTS.some((re) => re.test(u.hostname));
}

// What the consent page shows about the app (oxjob #2323): the MCP Worker answers, by request id, with where the
// authorization code goes and whether OpenAlex recognises the client. The page used to show a name from its own URL
// (`?client=`), which anyone can edit; the Worker's answer comes from the request it validated and will redirect.
// It is read from the same Worker as `return`, which oauthReturnUrlIsAllowed limits to our own deployments.
export function oauthRequestInfoUrl(returnUrl, requestId) {
    return new URL(`/oauth/request/${encodeURIComponent(requestId)}`, returnUrl).toString();
}

// Where access goes, in words, and the warning to show with it (null for none).
export function oauthDestination(info) {
    if (info?.redirect_kind === "web" && info.redirect_host) {
        return {
            text: info.redirect_host,
            warning: info.verified ? null : `Allow only if you trust ${info.redirect_host}.`,
        };
    }
    const where = info?.redirect_kind === "app" && info.redirect_scheme
        ? `the app on this computer that opens ${info.redirect_scheme}: links`
        : "an app on this computer";
    return {
        text: where,
        warning: info?.verified ? null : "Allow only if you just started connecting an app on this computer yourself.",
    };
}

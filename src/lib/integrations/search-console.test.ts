import { describe, expect, it, vi } from "vitest";
import { authorizeUrl, exchangeCode, googleConfig, newPkce, refreshAccessToken, revokeToken, SEARCH_CONSOLE_SCOPE } from "./google-oauth";
import { fetchSearchConsoleMonth, listSites, searchConsoleAdapter } from "./search-console";
import { ProviderError, ReauthRequiredError } from "./types";
import { createHash } from "node:crypto";

const cfg = { clientId: "cid", clientSecret: "csecret", redirectUri: "https://cyzor.example/api/integrations/google/callback" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const mockFetch = (...responses: Response[]) => {
  const fn = vi.fn();
  responses.forEach((r) => fn.mockResolvedValueOnce(r));
  return fn as unknown as typeof fetch & ReturnType<typeof vi.fn>;
};
const call = (f: ReturnType<typeof vi.fn>, i = 0) => ({ url: f.mock.calls[i][0] as string, init: f.mock.calls[i][1] as RequestInit });

describe("google oauth helpers", () => {
  it("builds a read-only, offline, PKCE authorisation URL", () => {
    const p = newPkce();
    const u = new URL(authorizeUrl(cfg, { state: p.state, challenge: p.challenge }));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("scope")).toBe(SEARCH_CONSOLE_SCOPE);
    expect(u.searchParams.get("scope")).toContain("readonly");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("redirect_uri")).toBe(cfg.redirectUri);
    expect(u.searchParams.get("client_secret")).toBeNull();
  });
  it("PKCE challenge is the S256 of the verifier and values are unique", () => {
    const a = newPkce(), b = newPkce();
    expect(a.challenge).toBe(createHash("sha256").update(a.verifier).digest("base64url"));
    expect(a.state).not.toBe(b.state);
  });
  it("requires configuration", () => {
    expect(() => googleConfig({} as NodeJS.ProcessEnv)).toThrow(ProviderError);
    expect(googleConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", NEXT_PUBLIC_SITE_URL: "https://x.test/" } as unknown as NodeJS.ProcessEnv).redirectUri)
      .toBe("https://x.test/api/integrations/google/callback");
  });
  it("exchanges a code with the verifier", async () => {
    const f = mockFetch(json({ access_token: "at", refresh_token: "rt", scope: SEARCH_CONSOLE_SCOPE }));
    expect(await exchangeCode(cfg, { code: "c", codeVerifier: "v" }, f)).toEqual({ accessToken: "at", refreshToken: "rt", scope: SEARCH_CONSOLE_SCOPE });
    const { url, init } = call(f);
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = init.body as URLSearchParams;
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code_verifier")).toBe("v");
  });
  it("maps invalid_grant to reauth required without leaking tokens", async () => {
    const f = mockFetch(json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400));
    await expect(refreshAccessToken(cfg, "secret-refresh-token", f)).rejects.toBeInstanceOf(ReauthRequiredError);
    const f2 = mockFetch(json({ error: "server_error" }, 500));
    await expect(refreshAccessToken(cfg, "secret-refresh-token", f2)).rejects.toThrow(/server_error/);
    await refreshAccessToken(cfg, "x", mockFetch(json({ access_token: "a" })));
  });
  it("revokes at the revoke endpoint", async () => {
    const f = mockFetch(new Response(null, { status: 200 }));
    await revokeToken("rt", f);
    expect(call(f).url).toBe("https://oauth2.googleapis.com/revoke");
    expect((call(f).init.body as URLSearchParams).get("token")).toBe("rt");
  });
});

describe("Search Console adapter", () => {
  it("lists only usable properties", async () => {
    const f = mockFetch(json({ siteEntry: [
      { siteUrl: "sc-domain:b.example", permissionLevel: "SITE_OWNER" },
      { siteUrl: "https://a.example/", permissionLevel: "SITE_FULL_USER" },
      { siteUrl: "https://c.example/", permissionLevel: "SITE_UNVERIFIED_USER" },
    ] }));
    const sites = await listSites("tok", f);
    expect(sites.map((s) => s.siteUrl)).toEqual(["https://a.example/", "sc-domain:b.example"]);
    expect(call(f).url).toBe("https://searchconsole.googleapis.com/webmasters/v3/sites");
    expect((call(f).init.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });
  it("queries the whole month with final data and an encoded property URL", async () => {
    const f = mockFetch(json({ rows: [{ clicks: 150, impressions: 4000, ctr: 0.0375, position: 9.8123 }] }));
    const r = await fetchSearchConsoleMonth("tok", "sc-domain:example.com", "2027-02", f, new Date("2027-03-20T00:00:00Z"));
    const { url, init } = call(f);
    expect(url).toBe("https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/searchAnalytics/query");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ startDate: "2027-02-01", endDate: "2027-02-28", dataState: "FINAL", type: "WEB" });
    expect(r.values).toEqual([
      { key: "clicks", value: 150 }, { key: "impressions", value: 4000 },
      { key: "ctr", value: 3.75 }, { key: "average_position", value: 9.81 },
    ]);
    expect(r.note).toBeUndefined();
  });
  it("encodes URL-prefix properties", async () => {
    const f = mockFetch(json({ rows: [] }));
    await fetchSearchConsoleMonth("tok", "https://example.com/", "2027-02", f);
    expect(call(f).url).toContain("/sites/https%3A%2F%2Fexample.com%2F/searchAnalytics/query");
  });
  it("returns no values and a note when there is no data, and flags a month in progress", async () => {
    const empty = await fetchSearchConsoleMonth("tok", "sc-domain:x", "2027-02", mockFetch(json({})), new Date("2027-03-20T00:00:00Z"));
    expect(empty.values).toEqual([]);
    expect(empty.note).toMatch(/no data/i);
    const partial = await fetchSearchConsoleMonth("tok", "sc-domain:x", "2027-02", mockFetch(json({ rows: [{ clicks: 1, impressions: 0, position: 5 }] })), new Date("2027-02-10T00:00:00Z"));
    expect(partial.note).toMatch(/not over/);
    expect(partial.values.find((v) => v.key === "ctr")?.value).toBe(0);
  });
  it("maps API failures to admin-safe messages", async () => {
    await expect(listSites("t", mockFetch(new Response("", { status: 401 })))).rejects.toBeInstanceOf(ReauthRequiredError);
    await expect(listSites("t", mockFetch(new Response("", { status: 403 })))).rejects.toThrow(/needs access/);
    await expect(listSites("t", mockFetch(new Response("", { status: 429 })))).rejects.toThrow(/rate limit/);
    await expect(listSites("t", mockFetch(new Response("", { status: 500 })))).rejects.toThrow(/500/);
  });
  it("connect requires the read-only scope and a refresh token", async () => {
    const ok = searchConsoleAdapter(cfg, mockFetch(json({ access_token: "a", refresh_token: "r", scope: `openid ${SEARCH_CONSOLE_SCOPE}` })));
    expect(await ok.connect({ code: "c", codeVerifier: "v", redirectUri: cfg.redirectUri })).toEqual({ refreshToken: "r" });
    const noScope = searchConsoleAdapter(cfg, mockFetch(json({ access_token: "a", refresh_token: "r", scope: "openid" })));
    await expect(noScope.connect({ code: "c", codeVerifier: "v", redirectUri: "" })).rejects.toThrow(/read access/);
    const noRefresh = searchConsoleAdapter(cfg, mockFetch(json({ access_token: "a", scope: SEARCH_CONSOLE_SCOPE })));
    await expect(noRefresh.connect({ code: "c", codeVerifier: "v", redirectUri: "" })).rejects.toThrow(/no refresh token/);
  });
  it("fetchMonth refreshes the token, then queries", async () => {
    const f = mockFetch(json({ access_token: "fresh" }), json({ rows: [{ clicks: 1, impressions: 10, position: 3 }] }));
    const a = searchConsoleAdapter(cfg, f);
    const r = await a.fetchMonth({ id: "i", client_id: "c", provider: "search_console", external_account_id: "sc-domain:x", refreshToken: "rt" }, "2027-01");
    expect(r.values).toHaveLength(4);
    expect((call(f, 1).init.headers as Record<string, string>).authorization).toBe("Bearer fresh");
    await expect(a.fetchMonth({ id: "i", client_id: "c", provider: "search_console", external_account_id: null, refreshToken: "rt" }, "2027-01")).rejects.toThrow(/property/);
  });
});

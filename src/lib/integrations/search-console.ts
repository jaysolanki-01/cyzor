import { monthEnd, monthStart, todayIST } from "@/lib/dates";
import { googleConfig, exchangeCode, refreshAccessToken, revokeToken, SEARCH_CONSOLE_SCOPE, type FetchLike, type GoogleConfig } from "@/lib/integrations/google-oauth";
import { ProviderError, ReauthRequiredError, type Adapter, type FetchResult } from "@/lib/integrations/types";

// API shape confirmed from Google's discovery document (searchconsole.googleapis.com/$discovery/rest?version=v1):
//   GET  /webmasters/v3/sites                              -> { siteEntry: [{ siteUrl, permissionLevel }] }
//   POST /webmasters/v3/sites/{siteUrl}/searchAnalytics/query
//        body { startDate, endDate, dataState, type, dimensions? }, dates are YYYY-MM-DD in PST (UTC-8)
//        response { rows: [{ keys?, clicks, impressions, ctr, position }] }
const API = "https://searchconsole.googleapis.com/webmasters/v3";
const OK_LEVELS = new Set(["SITE_OWNER", "SITE_FULL_USER", "SITE_RESTRICTED_USER"]);

export type Site = { siteUrl: string; permissionLevel: string };

async function api<T>(f: FetchLike, accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await f(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, ...(init?.body ? { "content-type": "application/json" } : {}) },
  });
  if (res.status === 401) throw new ReauthRequiredError();
  if (res.status === 403) throw new ProviderError("Google denied access. The connected Google account needs access to this Search Console property.");
  if (res.status === 404) throw new ProviderError("Search Console property not found for the connected account.");
  if (res.status === 429) throw new ProviderError("Search Console rate limit reached. Try again in a few minutes.");
  if (!res.ok) throw new ProviderError(`Search Console request failed (${res.status}).`);
  return (await res.json()) as T;
}

/** Properties the connected account can read (usable ones only). */
export async function listSites(accessToken: string, f: FetchLike = fetch): Promise<Site[]> {
  const r = await api<{ siteEntry?: Site[] }>(f, accessToken, "/sites");
  return (r.siteEntry ?? []).filter((s) => OK_LEVELS.has(s.permissionLevel)).sort((a, b) => a.siteUrl.localeCompare(b.siteUrl));
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Whole-site totals for the month: clicks, impressions, CTR (%), average position. */
export async function fetchSearchConsoleMonth(accessToken: string, siteUrl: string, month: string, f: FetchLike = fetch, now = new Date()): Promise<FetchResult> {
  const r = await api<{ rows?: { clicks: number; impressions: number; position: number }[] }>(
    f, accessToken, `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate: monthStart(month), endDate: monthEnd(month), dataState: "FINAL", type: "WEB" }) },
  );
  const note = monthEnd(month) >= todayIST(now) ? "This month is not over, so the figures are partial." : undefined;
  const row = r.rows?.[0];
  if (!row) return { values: [], note: note ?? "Search Console returned no data for this month." };
  return {
    note,
    values: [
      { key: "clicks", value: row.clicks },
      { key: "impressions", value: row.impressions },
      // Computed from the totals rather than trusting the API's ctr scale.
      { key: "ctr", value: row.impressions > 0 ? round((row.clicks / row.impressions) * 100, 2) : 0 },
      { key: "average_position", value: round(row.position, 2) },
    ],
  };
}

export function searchConsoleAdapter(cfg?: GoogleConfig, f: FetchLike = fetch): Adapter {
  const config = () => cfg ?? googleConfig();
  return {
    provider: "search_console",
    async connect({ code, codeVerifier }) {
      const t = await exchangeCode(config(), { code, codeVerifier }, f);
      if (!t.scope.split(" ").includes(SEARCH_CONSOLE_SCOPE)) throw new ProviderError("Google did not grant read access to Search Console.");
      if (!t.refreshToken) throw new ProviderError("Google returned no refresh token. Remove CYZOR in your Google account's third-party access list and connect again.");
      return { refreshToken: t.refreshToken };
    },
    async fetchMonth(integration, month) {
      if (!integration.external_account_id) throw new ProviderError("Choose a Search Console property first.");
      const token = await refreshAccessToken(config(), integration.refreshToken, f);
      return fetchSearchConsoleMonth(token, integration.external_account_id, month, f);
    },
    async disconnect(refreshToken) {
      await revokeToken(refreshToken, f);
    },
  };
}

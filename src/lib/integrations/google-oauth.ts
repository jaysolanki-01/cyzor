import { createHash, randomBytes } from "node:crypto";
import { ProviderError, ReauthRequiredError } from "@/lib/integrations/types";

// Endpoints from Google's published OIDC discovery document (accounts.google.com/.well-known/openid-configuration).
export const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export const OAUTH_COOKIE = "cyzor_oauth";
export type FetchLike = typeof fetch;
export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

export function googleConfig(env = process.env): GoogleConfig {
  const site = env.NEXT_PUBLIC_SITE_URL;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !site) {
    throw new ProviderError("Google is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and NEXT_PUBLIC_SITE_URL.");
  }
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, redirectUri: `${site.replace(/\/$/, "")}/api/integrations/google/callback` };
}

/** PKCE (S256) plus a random state, both single use. */
export function newPkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url"), state: randomBytes(24).toString("base64url") };
}

export function authorizeUrl(cfg: GoogleConfig, p: { state: string; challenge: string; scope?: string }): string {
  const q = new URLSearchParams({
    client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: "code",
    scope: p.scope ?? SEARCH_CONSOLE_SCOPE, state: p.state,
    code_challenge: p.challenge, code_challenge_method: "S256",
    access_type: "offline", // ask for a refresh token
    prompt: "consent", // make Google return the refresh token on every connect
    include_granted_scopes: "false",
  });
  return `${AUTH_ENDPOINT}?${q}`;
}

async function tokenRequest(body: Record<string, string>, f: FetchLike) {
  const res = await f(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; scope?: string; error?: string };
  if (!res.ok) {
    if (json.error === "invalid_grant") throw new ReauthRequiredError();
    throw new ProviderError(`Google token request failed (${json.error ?? res.status}).`);
  }
  return json;
}

export async function exchangeCode(cfg: GoogleConfig, p: { code: string; codeVerifier: string }, f: FetchLike = fetch) {
  const t = await tokenRequest({
    grant_type: "authorization_code", code: p.code, code_verifier: p.codeVerifier,
    client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: cfg.redirectUri,
  }, f);
  if (!t.access_token) throw new ProviderError("Google did not return an access token.");
  return { accessToken: t.access_token, refreshToken: t.refresh_token, scope: t.scope ?? "" };
}

export async function refreshAccessToken(cfg: GoogleConfig, refreshToken: string, f: FetchLike = fetch): Promise<string> {
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: cfg.clientId, client_secret: cfg.clientSecret }, f);
  if (!t.access_token) throw new ProviderError("Google did not return an access token.");
  return t.access_token;
}

export async function revokeToken(token: string, f: FetchLike = fetch): Promise<void> {
  await f(REVOKE_ENDPOINT, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) });
}

import type { Source } from "@/lib/report";

export type MetricValue = { key: string; value: number };
export type FetchResult = { values: MetricValue[]; note?: string };

/** Stored integration, without the token. The token is decrypted only inside server-side adapter calls. */
export type IntegrationRef = { id: string; client_id: string; provider: Source; external_account_id: string | null };

/** One adapter per provider (spec section 10). Tokens never leave the server. */
export interface Adapter {
  provider: Source;
  /** Exchange an OAuth code for credentials. The caller encrypts and stores `refreshToken`. */
  connect(input: { code: string; codeVerifier: string; redirectUri: string }): Promise<{ refreshToken: string }>;
  /** Fetch one month of values for the connected account. `month` is YYYY-MM. */
  fetchMonth(integration: IntegrationRef & { refreshToken: string }, month: string): Promise<FetchResult>;
  /** Revoke access at the provider. Best effort. */
  disconnect(refreshToken: string): Promise<void>;
}

/** The provider says the stored authorisation no longer works; an admin must connect again. */
export class ReauthRequiredError extends Error {
  constructor(message = "Authorisation expired or was revoked. Connect again.") { super(message); this.name = "ReauthRequiredError"; }
}
/** A provider failure with a message that is safe to show an admin (never contains tokens). */
export class ProviderError extends Error {
  constructor(message: string) { super(message); this.name = "ProviderError"; }
}

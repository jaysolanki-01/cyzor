# Search Console integration: setup

CYZOR reads whole-site totals (clicks, impressions, CTR, average position) for a month, read-only. Manual entry always works without this.

## What you set up (once)

1. **Google Cloud project** owned by Sarvopaya. Enable **Google Search Console API**.
2. **OAuth consent screen**. Add only this scope:
   `https://www.googleapis.com/auth/webmasters.readonly` ("View Search Console data for your verified sites").
3. **OAuth client**, type **Web application**. Authorised redirect URI, exactly:
   `{NEXT_PUBLIC_SITE_URL}/api/integrations/google/callback`
   (add one for local development too, for example `http://localhost:3000/api/integrations/google/callback`).
4. Set environment variables (names only in `.env.example`):
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` from the OAuth client
   - `INTEGRATION_ENC_KEY`: `openssl rand -base64 32`. Losing it means every client must be reconnected.
   - `NEXT_PUBLIC_SITE_URL`

## Per client

1. In Search Console, make sure the Google account you will use is an owner or user of the client's property.
2. In CYZOR: **Admin > Integrations > Connect Search Console** for that client, approve on Google.
3. Choose the property (URL-prefix like `https://example.com/`, or domain like `sc-domain:example.com`). Only properties the account can read are offered.
4. **Results > Sync now** pulls the selected month.

## Behaviour

- Tokens: only the refresh token is stored, encrypted (AES-256-GCM) with `INTEGRATION_ENC_KEY`. It is never sent to the browser and never logged. The database role used by the browser cannot read the column.
- Manual values are never overwritten by a sync. If a manual value differs from the synced one, the sync message lists both. To use the synced value, clear the manual field, save, and sync again.
- Data comes from `searchAnalytics.query` with `dataState: FINAL`, type web, no dimensions. Dates are interpreted by Google in Pacific time (UTC-8), so the first and last day can differ slightly from an India calendar month.
- CTR is computed from clicks and impressions. Average position: lower is better.
- Disconnect revokes the token at Google (best effort) and deletes the stored token. Saved metrics stay.

## Things to check yourself (not verified from Google's docs in this build)

- Whether the consent screen needs Google verification for this scope before use outside test users.
- Refresh-token lifetime while the consent screen is in "Testing" status. Expiry shows in CYZOR as "Needs reconnecting".
- Search Console data delay and API quotas.

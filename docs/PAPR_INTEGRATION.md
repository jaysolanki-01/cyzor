# PAPR to CYZOR: proposal accepted handoff

When a client accepts a proposal in PAPR, PAPR sends one signed HTTP request to CYZOR. CYZOR creates the client (if new), attaches the services and generates the first task list.

## Endpoint

`POST {CYZOR_BASE_URL}/api/webhooks/papr`

Send it from PAPR's server. Never from a browser.

## Shared secret

One secret string, at least 32 random characters, held by both apps. In CYZOR it is `PAPR_WEBHOOK_SECRET`. In PAPR store it as a server-side secret. Generate with `openssl rand -hex 32`. To rotate: set the new value in CYZOR and PAPR in the same deploy window; requests signed with the old value fail with 401 and should be retried.

## Request

Headers:

| Header | Value |
|---|---|
| `Content-Type` | `application/json` |
| `X-Papr-Timestamp` | Current Unix time in **seconds**, as a string |
| `X-Papr-Signature` | `sha256=` + lowercase hex HMAC-SHA256 |

Signature: HMAC-SHA256, key = the shared secret, message = `{timestamp}.{raw body}` (the timestamp, a dot, then the exact bytes you send as the body). Sign the final serialized string and send that same string. Do not re-serialize.

```js
// Node
import { createHmac } from "node:crypto";
const body = JSON.stringify(payload);
const timestamp = String(Math.floor(Date.now() / 1000));
const signature = "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
await fetch(url, { method: "POST", headers: {
  "content-type": "application/json", "x-papr-timestamp": timestamp, "x-papr-signature": signature }, body });
```

CYZOR rejects timestamps more than 5 minutes (300 s) away from its own clock, so keep PAPR's server clock on NTP.

Body:

```json
{
  "event": "proposal.accepted",
  "proposal_id": "PROP-2027-0042",
  "accepted_at": "2027-01-05T10:15:00+05:30",
  "client": { "external_ref": "PAPR-CLIENT-118", "name": "Client Name" },
  "services": [
    { "key": "seo", "start_month": "2027-02", "targets": {} },
    { "key": "social", "start_month": "2027-02", "targets": {} }
  ]
}
```

| Field | Rules |
|---|---|
| `event` | Must be `proposal.accepted`. Other event names get `200` with `status: "ignored"`. |
| `proposal_id` | Unique per proposal, stable across retries. This is the idempotency key. |
| `accepted_at` | ISO-8601 with a time zone or `Z`. |
| `client.external_ref` | PAPR's permanent client id. CYZOR matches clients **only** by this, never by name. Never reuse it for a different client. |
| `client.name` | Used only when the client is new. A name change in PAPR does not rename an existing CYZOR client. |
| `services[].key` | One of the keys below. |
| `services[].start_month` | `YYYY-MM`. Recurring services create tasks every month from here. One-off services create their tasks once, in this month. |
| `services[].targets` | Accepted and stored, **not applied yet**. The format is still to be agreed. Send `{}` for now. The admin sees a note when it is non-empty. |

Service keys: `seo`, `social`, `meta_ads`, `google_ads`, `d2c`, `website`, `ecommerce`, `landing`, `cro`, `whatsapp`, `crm`, `automation`, `branding`, `consulting`.

An unknown key does not fail the request. The event is stored, flagged "Needs attention" in CYZOR Admin > Inbound events, and an admin can reprocess it after adding the service.

## Responses

| Status | Meaning | PAPR should |
|---|---|---|
| `200` `{"status":"processed"}` | Applied. | Mark delivered. |
| `200` `{"status":"duplicate"}` | This `proposal_id` was already received. Nothing changed. | Mark delivered. |
| `200` `{"status":"ignored"}` | Event type not handled. | Mark delivered. |
| `400` | Payload invalid; `error` says which field. | Do not retry. Fix the payload. |
| `401` | Bad signature, missing headers, or timestamp outside the window. | Check the secret, body bytes and clock. Re-sign with a fresh timestamp before retrying. |
| `413` | Body over 256 KB. | Do not retry. |
| `500` | CYZOR failed. Nothing was saved. | Retry with backoff (for example 1, 5, 15, 60 minutes), re-signing each time. Safe because of idempotency. |

`processed` includes `client_id` and `unknown_services` (empty when all keys were recognised).

## Idempotency

Processing is a single database transaction keyed on `proposal_id`. Sending the same proposal again, even with a different body, changes nothing and returns `duplicate`. If PAPR must correct a proposal after sending, make the change in CYZOR Admin, or send a new `proposal_id`.

## Testing

From the CYZOR repo, with the same secret in `.env.local`:

```bash
pnpm papr:test --proposal-id demo-1
pnpm papr:test --proposal-id demo-1      # second send: status "duplicate"
pnpm papr:test --services seo,social --client-ref demo-2
pnpm papr:test --tamper                  # expect 401
pnpm papr:test --stale                   # expect 401
```

Use test data only. Test clients created this way appear in CYZOR and can be made inactive in Admin.

## Checklist for the PAPR side

1. Add the shared secret as a server-side secret.
2. On acceptance, build the payload with PAPR's permanent `client.external_ref` and a stable `proposal_id`.
3. Serialize once, sign `{timestamp}.{body}`, send those exact bytes.
4. Treat `200` as done; retry `5xx` and network errors with backoff, re-signing each attempt.
5. Alert on repeated `401` or `400`.

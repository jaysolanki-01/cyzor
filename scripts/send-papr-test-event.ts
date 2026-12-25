/**
 * Send a signed proposal.accepted test event to CYZOR.
 *
 *   pnpm papr:test                                   # defaults, to http://localhost:3000
 *   pnpm papr:test --proposal-id demo-1              # send the same id twice to see idempotency
 *   pnpm papr:test --services seo,social --start-month 2027-01
 *   pnpm papr:test --tamper                          # signature does not match the body (expect 401)
 *   pnpm papr:test --stale                           # old timestamp (expect 401)
 *
 * Reads PAPR_WEBHOOK_SECRET from the environment (use --env-file=.env.local). Test data only.
 */
import { currentMonthIST } from "../src/lib/dates";
import { sign } from "../src/lib/hmac";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const secret = process.env.PAPR_WEBHOOK_SECRET;
if (!secret) {
  console.error("Set PAPR_WEBHOOK_SECRET (for example: pnpm papr:test with --env-file=.env.local).");
  process.exit(1);
}
const url = opt("url", "http://localhost:3000") + "/api/webhooks/papr";
const month = opt("start-month", currentMonthIST());
const payload = {
  event: "proposal.accepted",
  proposal_id: opt("proposal-id", `test-${Date.now()}`),
  accepted_at: new Date().toISOString(),
  client: { external_ref: opt("client-ref", "test-client-1"), name: opt("client-name", "Test Client (fictional)") },
  services: opt("services", "seo").split(",").map((key) => ({ key: key.trim(), start_month: month, targets: {} })),
};

const body = JSON.stringify(payload);
const now = Math.floor(Date.now() / 1000);
const timestamp = String(flag("stale") ? now - 3600 : now);
const signature = `sha256=${sign(secret, timestamp, flag("tamper") ? body + " " : body)}`;

async function main() {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-papr-timestamp": timestamp, "x-papr-signature": signature },
    body,
  });
  console.log(`POST ${url} -> ${res.status}`);
  console.log(await res.text());
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

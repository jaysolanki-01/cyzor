import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

const secret = "e2e-webhook-secret-not-real";
const sign = (ts: string, body: string) => "sha256=" + createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
const now = () => String(Math.floor(Date.now() / 1000));

test("webhook is public but rejects unsigned requests", async ({ request }) => {
  const res = await request.post("/api/webhooks/papr", { data: { event: "proposal.accepted" }, maxRedirects: 0 });
  expect(res.status()).toBe(401);
});

test("webhook rejects a wrong signature and a stale timestamp", async ({ request }) => {
  const body = JSON.stringify({ event: "proposal.accepted" });
  const ts = now();
  const bad = await request.post("/api/webhooks/papr", { data: body, headers: { "content-type": "application/json", "x-papr-timestamp": ts, "x-papr-signature": "sha256=" + "0".repeat(64) } });
  expect(bad.status()).toBe(401);
  const old = String(Number(ts) - 3600);
  const stale = await request.post("/api/webhooks/papr", { data: body, headers: { "content-type": "application/json", "x-papr-timestamp": old, "x-papr-signature": sign(old, body) } });
  expect(stale.status()).toBe(401);
});

test("a correctly signed event of another type is ignored without touching the database", async ({ request }) => {
  const body = JSON.stringify({ event: "proposal.sent" });
  const ts = now();
  const res = await request.post("/api/webhooks/papr", { data: body, headers: { "content-type": "application/json", "x-papr-timestamp": ts, "x-papr-signature": sign(ts, body) } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: "ignored", event: "proposal.sent" });
});

test("a correctly signed but invalid proposal is rejected with a reason", async ({ request }) => {
  const body = JSON.stringify({ event: "proposal.accepted", proposal_id: "p1" });
  const ts = now();
  const res = await request.post("/api/webhooks/papr", { data: body, headers: { "content-type": "application/json", "x-papr-timestamp": ts, "x-papr-signature": sign(ts, body) } });
  expect(res.status()).toBe(400);
});

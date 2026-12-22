import { describe, expect, it } from "vitest";
import { sign, verify } from "./hmac";

const secret = "test-secret";
const body = '{"event":"proposal.accepted"}';
const now = 1_800_000_000;
const ts = String(now);
const good = `sha256=${sign(secret, ts, body)}`;

describe("webhook signature", () => {
  it("accepts a correct signature", () => {
    expect(verify({ secret, timestamp: ts, signature: good, rawBody: body, nowSeconds: now })).toEqual({ ok: true });
  });
  it("accepts the hex without the sha256= prefix", () => {
    expect(verify({ secret, timestamp: ts, signature: sign(secret, ts, body), rawBody: body, nowSeconds: now }).ok).toBe(true);
  });
  it("rejects a changed body, wrong secret, or changed timestamp", () => {
    expect(verify({ secret, timestamp: ts, signature: good, rawBody: body + " ", nowSeconds: now })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verify({ secret: "other", timestamp: ts, signature: good, rawBody: body, nowSeconds: now }).ok).toBe(false);
    expect(verify({ secret, timestamp: String(now + 1), signature: good, rawBody: body, nowSeconds: now + 1 }).ok).toBe(false);
  });
  it("rejects old and far-future timestamps even with a valid signature", () => {
    const old = String(now - 301);
    expect(verify({ secret, timestamp: old, signature: sign(secret, old, body), rawBody: body, nowSeconds: now })).toEqual({ ok: false, reason: "stale" });
    const future = String(now + 301);
    expect(verify({ secret, timestamp: future, signature: sign(secret, future, body), rawBody: body, nowSeconds: now }).ok).toBe(false);
    const edge = String(now - 300);
    expect(verify({ secret, timestamp: edge, signature: sign(secret, edge, body), rawBody: body, nowSeconds: now }).ok).toBe(true);
  });
  it("rejects missing or malformed headers and short signatures", () => {
    expect(verify({ secret, timestamp: null, signature: good, rawBody: body, nowSeconds: now }).ok).toBe(false);
    expect(verify({ secret, timestamp: ts, signature: null, rawBody: body, nowSeconds: now }).ok).toBe(false);
    expect(verify({ secret, timestamp: "abc", signature: good, rawBody: body, nowSeconds: now }).ok).toBe(false);
    expect(verify({ secret, timestamp: ts, signature: "sha256=abcd", rawBody: body, nowSeconds: now }).ok).toBe(false);
  });
});

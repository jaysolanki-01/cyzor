import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_TOLERANCE_SECONDS = 300;

/** Hex HMAC-SHA256 over `${timestamp}.${rawBody}`. Used by the PAPR sender and by our verifier. */
export function sign(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export type Verdict = { ok: true } | { ok: false; reason: "missing" | "stale" | "bad_signature" };

/**
 * Verify a signed request. The signature header is `sha256=<hex>`. The timestamp is Unix seconds
 * and must be within the tolerance of `nowSeconds` (either direction), which limits replay.
 */
export function verify(opts: { secret: string; timestamp: string | null; signature: string | null; rawBody: string; nowSeconds: number }): Verdict {
  const { secret, timestamp, signature, rawBody, nowSeconds } = opts;
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "missing" };
  if (Math.abs(nowSeconds - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return { ok: false, reason: "stale" };
  const given = Buffer.from(signature.replace(/^sha256=/, ""), "utf8");
  const want = Buffer.from(sign(secret, timestamp, rawBody), "utf8");
  if (given.length !== want.length || !timingSafeEqual(given, want)) return { ok: false, reason: "bad_signature" };
  return { ok: true };
}

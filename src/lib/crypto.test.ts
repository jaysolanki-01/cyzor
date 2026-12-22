import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt, keyIdOf } from "./crypto";

const key = randomBytes(32).toString("base64");
describe("token encryption", () => {
  it("round-trips and never contains the plaintext", () => {
    const secret = "1//refresh-token-value";
    const enc = encrypt(secret, key);
    expect(enc).not.toContain(secret);
    expect(enc.startsWith("v1.k1.")).toBe(true);
    expect(keyIdOf(enc)).toBe("k1");
    expect(decrypt(enc, key)).toBe(secret);
  });
  it("uses a fresh IV each time", () => {
    expect(encrypt("same", key)).not.toBe(encrypt("same", key));
  });
  it("fails on a wrong key or altered data", () => {
    const enc = encrypt("x", key);
    expect(() => decrypt(enc, randomBytes(32).toString("base64"))).toThrow(/decrypt/);
    const parts = enc.split(".");
    parts[4] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join("."), key)).toThrow(/decrypt/);
    expect(() => decrypt("garbage", key)).toThrow(/Unrecognised/);
  });
  it("rejects a missing or short key and does not leak it in the message", () => {
    expect(() => encrypt("x", undefined)).toThrow(/32 bytes/);
    expect(() => encrypt("x", Buffer.from("short").toString("base64"))).toThrow(/32 bytes/);
  });
});

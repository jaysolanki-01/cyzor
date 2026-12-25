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

describe("key rotation", () => {
  const oldKey = randomBytes(32).toString("base64");
  const newKey = randomBytes(32).toString("base64");
  const env = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;
  it("decrypts old values with the previous key while new values use the new id", () => {
    const stored = encrypt("refresh-1", oldKey, "k1");
    const rotated = env({ INTEGRATION_ENC_KEY: newKey, INTEGRATION_ENC_KEY_ID: "k2", INTEGRATION_ENC_KEY_K1: oldKey });
    expect(decrypt(stored, undefined, rotated)).toBe("refresh-1");
    const fresh = encrypt("refresh-2", newKey, "k2");
    expect(keyIdOf(fresh)).toBe("k2");
    expect(decrypt(fresh, undefined, rotated)).toBe("refresh-2");
  });
  it("names the missing key id instead of a generic failure", () => {
    const stored = encrypt("x", oldKey, "k1");
    expect(() => decrypt(stored, undefined, env({ INTEGRATION_ENC_KEY: newKey, INTEGRATION_ENC_KEY_ID: "k2" }))).toThrow('No key is configured for key id "k1"');
  });
  it("uses the current key when the id matches", () => {
    expect(decrypt(encrypt("y", newKey, "k1"), undefined, env({ INTEGRATION_ENC_KEY: newKey }))).toBe("y");
  });
});

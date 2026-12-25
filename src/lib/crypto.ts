import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for integration tokens. Output: `v1.<keyId>.<iv>.<tag>.<ciphertext>` (base64url parts).
 * The key is 32 bytes, base64, from INTEGRATION_ENC_KEY. Never log inputs or outputs of these functions.
 */
const VERSION = "v1";

function keyFrom(b64: string | undefined): Buffer {
  const key = Buffer.from(b64 ?? "", "base64");
  if (key.length !== 32) throw new Error("INTEGRATION_ENC_KEY must be 32 bytes, base64 encoded");
  return key;
}

export function encrypt(plaintext: string, keyB64 = process.env.INTEGRATION_ENC_KEY, keyId = currentKeyId()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(keyB64), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [VERSION, keyId, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/**
 * Key for a stored key id. The current key is INTEGRATION_ENC_KEY (id from INTEGRATION_ENC_KEY_ID,
 * default "k1"). To rotate: set a new INTEGRATION_ENC_KEY with a new id, and keep the old one as
 * INTEGRATION_ENC_KEY_<OLD_ID> (for example INTEGRATION_ENC_KEY_K1) until tokens are re-saved.
 */
export function currentKeyId(env: NodeJS.ProcessEnv = process.env): string {
  return env.INTEGRATION_ENC_KEY_ID || "k1";
}
function keyForId(id: string, env: NodeJS.ProcessEnv): string | undefined {
  return id === currentKeyId(env) ? env.INTEGRATION_ENC_KEY : env[`INTEGRATION_ENC_KEY_${id.toUpperCase()}`];
}

export function decrypt(payload: string, keyB64?: string, env: NodeJS.ProcessEnv = process.env): string {
  const [v, id, iv, tag, ct] = payload.split(".");
  if (v !== VERSION || !iv || !tag || !ct) throw new Error("Unrecognised encrypted value");
  const key = keyB64 ?? keyForId(id, env);
  if (!key) throw new Error(`No key is configured for key id "${id}"`);
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(key), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  try {
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Could not decrypt value (wrong key or altered data)");
  }
}

export const keyIdOf = (payload: string) => payload.split(".")[1] ?? "";

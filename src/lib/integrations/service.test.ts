import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = { id: string; client_id: string; provider: string; external_account_id: string | null; token_ciphertext: string | null; status: string };
let row: Row | null;
let updates: Record<string, unknown>[];

// Minimal stand-in for the Supabase query builder used by service.ts.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }),
      update: (u: Record<string, unknown>) => ({ eq: () => ({ eq: async () => { updates.push(u); return { error: null }; } }) }),
    }),
  }),
}));

const revoke = vi.fn(async () => new Response(null, { status: 200 }));
vi.stubGlobal("fetch", revoke);

describe("disconnect", () => {
  beforeEach(() => {
    updates = []; revoke.mockClear();
    process.env.INTEGRATION_ENC_KEY = randomBytes(32).toString("base64");
    delete process.env.INTEGRATION_ENC_KEY_ID;
  });

  it("revokes at the provider and clears the stored token", async () => {
    const { encrypt } = await import("@/lib/crypto");
    const { disconnect } = await import("./service");
    row = { id: "i", client_id: "c", provider: "search_console", external_account_id: "sc-domain:x", token_ciphertext: encrypt("refresh-token"), status: "connected" };
    await disconnect("c", "search_console");
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(updates).toEqual([{ token_ciphertext: null, key_id: null, external_account_id: null, status: "disconnected" }]);
  });

  it("still clears the connection when the token cannot be decrypted (key lost or changed)", async () => {
    const { encrypt } = await import("@/lib/crypto");
    const { disconnect } = await import("./service");
    const stored = encrypt("refresh-token");
    process.env.INTEGRATION_ENC_KEY = randomBytes(32).toString("base64"); // a different key now
    row = { id: "i", client_id: "c", provider: "search_console", external_account_id: null, token_ciphertext: stored, status: "connected" };
    await expect(disconnect("c", "search_console")).resolves.toBeUndefined();
    expect(revoke).not.toHaveBeenCalled();
    expect(updates).toEqual([{ token_ciphertext: null, key_id: null, external_account_id: null, status: "disconnected" }]);
  });

  it("clears the connection when no token was ever stored", async () => {
    const { disconnect } = await import("./service");
    row = null;
    await disconnect("c", "search_console");
    expect(updates).toHaveLength(1);
  });
});

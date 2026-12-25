import "server-only";
import { decrypt, encrypt } from "@/lib/crypto";
import { searchConsoleAdapter } from "@/lib/integrations/search-console";
import { ProviderError, ReauthRequiredError, type Adapter } from "@/lib/integrations/types";
import type { Source } from "@/lib/report";
import { createAdminClient } from "@/lib/supabase/admin";

export function getAdapter(provider: string): Adapter {
  if (provider === "search_console") return searchConsoleAdapter();
  throw new ProviderError("This provider is not available yet.");
}

type Row = { id: string; client_id: string; provider: Source; external_account_id: string | null; token_ciphertext: string | null; status: string };

async function load(clientId: string, provider: Source): Promise<Row | null> {
  const { data, error } = await createAdminClient().from("integrations")
    .select("id, client_id, provider, external_account_id, token_ciphertext, status")
    .eq("client_id", clientId).eq("provider", provider).maybeSingle<Row>();
  if (error) throw new Error(error.message);
  return data;
}

/** Decrypted refresh token for server-side adapter calls only. Never return this to a client. */
export async function getRefreshToken(clientId: string, provider: Source): Promise<{ row: Row; refreshToken: string } | null> {
  const row = await load(clientId, provider);
  if (!row?.token_ciphertext) return null;
  return { row, refreshToken: decrypt(row.token_ciphertext) };
}

export async function saveConnection(clientId: string, provider: Source, refreshToken: string) {
  const enc = encrypt(refreshToken);
  const { error } = await createAdminClient().from("integrations").upsert({
    client_id: clientId, provider, token_ciphertext: enc, key_id: enc.split(".")[1], status: "connected",
    external_account_id: null, last_synced_at: null,
  }, { onConflict: "client_id,provider" });
  if (error) throw new Error(error.message);
}

export async function setProperty(clientId: string, provider: Source, accountId: string) {
  const { error } = await createAdminClient().from("integrations").update({ external_account_id: accountId }).eq("client_id", clientId).eq("provider", provider);
  if (error) throw new Error(error.message);
}

export async function markStatus(clientId: string, provider: Source, status: "connected" | "error") {
  await createAdminClient().from("integrations").update({ status }).eq("client_id", clientId).eq("provider", provider);
}

export async function disconnect(clientId: string, provider: Source) {
  // Revoking at the provider is best effort. A token that cannot be decrypted (lost or rotated
  // key) must not stop the admin from clearing the connection, so decryption errors are tolerated.
  const token = await getRefreshToken(clientId, provider).then((f) => f?.refreshToken ?? null, () => null);
  if (token) await getAdapter(provider).disconnect(token).catch(() => undefined);
  const { error } = await createAdminClient().from("integrations")
    .update({ token_ciphertext: null, key_id: null, external_account_id: null, status: "disconnected" })
    .eq("client_id", clientId).eq("provider", provider);
  if (error) throw new Error(error.message);
}

export type SyncSummary = { written: number; keptManual: { key: string; manual: number; synced: number }[]; note?: string };

/** Fetch a month from the provider and store it. Manual values are kept and reported, never overwritten. */
export async function syncMonth(clientId: string, provider: Source, month: string): Promise<SyncSummary> {
  const found = await getRefreshToken(clientId, provider);
  if (!found || found.row.status === "disconnected") throw new ProviderError("Connect this provider first.");
  let result;
  try {
    result = await getAdapter(provider).fetchMonth({ id: found.row.id, client_id: clientId, provider, external_account_id: found.row.external_account_id, refreshToken: found.refreshToken }, month);
  } catch (e) {
    if (e instanceof ReauthRequiredError) await markStatus(clientId, provider, "error");
    throw e;
  }
  const admin = createAdminClient();
  let written = 0;
  let keptManual: SyncSummary["keptManual"] = [];
  if (result.values.length) {
    const { data, error } = await admin.rpc("upsert_synced_metrics", { p_client: clientId, p_month: `${month}-01`, p_source: provider, p_rows: result.values });
    if (error) throw new Error(error.message);
    const d = data as { written: number; kept_manual: SyncSummary["keptManual"] };
    written = d.written; keptManual = d.kept_manual;
  }
  await admin.from("integrations").update({ last_synced_at: new Date().toISOString(), status: "connected" }).eq("client_id", clientId).eq("provider", provider);
  return { written, keptManual, note: result.note };
}

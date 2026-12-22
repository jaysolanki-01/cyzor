"use server";

import { z } from "zod";
import { done, dbError, fail, parseForm, type ActionState } from "@/lib/actions";
import { requireAdmin } from "@/lib/auth";
import { SOURCES, type Source } from "@/lib/report";
import { createClient } from "@/lib/supabase/server";
import { syncMonth } from "@/lib/integrations/service";
import { ProviderError } from "@/lib/integrations/types";

const head = z.object({ client_id: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

/** Save manual metric values. Fields are named m__<source>__<key>. Blank clears a manual value. */
export async function saveMetrics(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const h = parseForm(head, form);
  if ("error" in h) return fail(h.error);
  const supabase = await createClient();
  // Synced values shown in the form must not turn into manual ones just because the form was saved.
  const { data: existing, error: loadError } = await supabase.from("metrics").select("source, key, value, origin")
    .eq("client_id", h.data.client_id).eq("month", `${h.data.month}-01`).returns<{ source: string; key: string; value: number | string; origin: "manual" | "api" }[]>();
  if (loadError) return fail(dbError(loadError));
  const current = (source: string, key: string) => existing.find((e) => e.source === source && e.key === key);
  const upserts: { client_id: string; month: string; source: Source; key: string; value: number; origin: "manual"; fetched_at: null }[] = [];
  const clears: { source: Source; key: string }[] = [];

  for (const [name, raw] of form.entries()) {
    const m = /^m__([a-z_]+)__([a-z_]+)$/.exec(name);
    if (!m) continue;
    const source = m[1] as Source, key = m[2];
    if (!SOURCES[source]?.metrics.some((d) => d.key === key)) return fail(`Unknown metric: ${source} ${key}`);
    const text = String(raw).trim().replace(/,/g, "");
    const cur = current(source, key);
    if (text === "") { if (cur?.origin === "manual") clears.push({ source, key }); continue; }
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0) return fail(`${SOURCES[source].label}, ${key}: enter a number of 0 or more.`);
    if (cur?.origin === "api" && Number(cur.value) === n) continue; // unchanged synced value
    upserts.push({ client_id: h.data.client_id, month: `${h.data.month}-01`, source, key, value: n, origin: "manual", fetched_at: null });
  }
  if (upserts.length) {
    const { error } = await supabase.from("metrics").upsert(upserts, { onConflict: "client_id,month,source,key" });
    if (error) return fail(dbError(error));
  }
  for (const c of clears) {
    // Only manual values are cleared here; a synced value is never deleted by a blank field.
    const { error } = await supabase.from("metrics").delete()
      .eq("client_id", h.data.client_id).eq("month", `${h.data.month}-01`).eq("source", c.source).eq("key", c.key).eq("origin", "manual");
    if (error) return fail(dbError(error));
  }
  return done("Results saved.");
}

/** "Sync now": pull the month from the provider. Manual values are kept and listed, never overwritten. */
export async function syncNow(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(head.extend({ source: z.enum(["search_console"]) }), form);
  if ("error" in p) return fail(p.error);
  try {
    const r = await syncMonth(p.data.client_id, p.data.source, p.data.month);
    const kept = r.keptManual.length
      ? ` Kept your manual value for ${r.keptManual.map((k) => `${k.key} (yours ${k.manual}, synced ${k.synced})`).join(", ")}. Clear the field and sync again to use the synced value.`
      : "";
    return done(`Synced ${r.written} value${r.written === 1 ? "" : "s"}.${kept}${r.note ? ` ${r.note}` : ""}`);
  } catch (e) {
    if (e instanceof ProviderError || (e instanceof Error && e.name === "ReauthRequiredError")) return fail(e.message);
    console.error("sync failed", e instanceof Error ? e.message : "unknown");
    return fail("Sync failed. Try again, or enter values by hand.");
  }
}

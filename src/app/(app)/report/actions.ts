"use server";

import { z } from "zod";
import { done, dbError, fail, parseForm, type ActionState } from "@/lib/actions";
import { requireAdmin } from "@/lib/auth";
import { unapprovedCounted } from "@/lib/report";
import { loadReport } from "@/lib/report-data";
import { createClient } from "@/lib/supabase/server";

const head = z.object({ client_id: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

export async function saveReportNotes(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(head.extend({ notes: z.string().max(5000), next_plan: z.string().max(5000) }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.from("reports").upsert(
    { client_id: p.data.client_id, month: `${p.data.month}-01`, notes: p.data.notes, next_plan: p.data.next_plan },
    { onConflict: "client_id,month" }, // status and snapshot of an existing report are left as they are
  );
  if (error) return fail(dbError(error));
  return done("Notes saved.");
}

/**
 * Approve the report: freeze the snapshot and its hash. The server rebuilds the snapshot itself
 * and refuses if it differs from what the admin reviewed, or if unapproved counted work was not acknowledged.
 */
export async function approveReport(_p: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const p = parseForm(head.extend({ reviewed_hash: z.string().length(64), acknowledge: z.string().optional() }), form);
  if ("error" in p) return fail(p.error);

  const live = await loadReport(p.data.client_id, p.data.month);
  if (live.hash !== p.data.reviewed_hash) return fail("The data changed while you were reviewing. Reload and review again.");
  const pending = unapprovedCounted(live.tasks);
  if (pending.length > 0 && p.data.acknowledge !== "on") {
    return fail(`${pending.length} task${pending.length === 1 ? " has" : "s have"} delivered work that is not approved and will not count. Tick the box to approve anyway.`);
  }
  const supabase = await createClient();
  const { error } = await supabase.from("reports").upsert({
    client_id: p.data.client_id, month: `${p.data.month}-01`, status: "approved",
    snapshot: live.snapshot, snapshot_hash: live.hash, approved_by: user.id, approved_at: new Date().toISOString(),
  }, { onConflict: "client_id,month" });
  if (error) return fail(dbError(error));
  return done("Report approved. The PDF is now frozen.");
}

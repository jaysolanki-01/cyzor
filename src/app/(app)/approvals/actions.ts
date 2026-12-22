"use server";

import { z } from "zod";
import { done, dbError, fail, parseForm, type ActionState } from "@/lib/actions";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function approveTask(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ task_id: z.uuid() }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_task", { p_task_id: p.data.task_id });
  if (error) return fail(dbError(error));
  return done("Approved.");
}

export async function sendBackTask(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ task_id: z.uuid(), note: z.string().trim().min(1, "A note is required to send back").max(1000) }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_back_task", { p_task_id: p.data.task_id, p_note: p.data.note });
  if (error) return fail(dbError(error));
  return done("Sent back.");
}

"use server";

import { z } from "zod";
import { done, dbError, fail, parseForm, type ActionState } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function startTimer(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  const p = parseForm(z.object({ task_id: z.uuid() }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_timer", { p_task: p.data.task_id });
  if (error) return fail(dbError(error));
  return done("Timer started.");
}

export async function stopTimer(): Promise<ActionState> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stop_timer");
  if (error) return fail(error.code === "P0001" ? "No timer is running." : dbError(error));
  return done(`Timer stopped: ${data} min logged.`);
}

const manualSchema = z.object({
  task_id: z.uuid(),
  date: z.iso.date(),
  hours: z.coerce.number().int().min(0).max(24).default(0),
  minutes: z.coerce.number().int().min(0).max(59).default(0),
  note: z.string().trim().max(500).optional(),
});
export async function addTimeEntry(_p: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const p = parseForm(manualSchema, form);
  if ("error" in p) return fail(p.error);
  const total = p.data.hours * 60 + p.data.minutes;
  if (total < 1 || total > 1440) return fail("Enter between 1 minute and 24 hours.");
  const supabase = await createClient();
  const { error } = await supabase.from("time_entries").insert({
    task_id: p.data.task_id, user_id: user.id, date: p.data.date, minutes: total, note: p.data.note || null,
  });
  if (error) return fail(dbError(error));
  return done("Time logged.");
}

export async function deleteTimeEntry(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  const p = parseForm(z.object({ id: z.uuid() }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { data, error } = await supabase.from("time_entries").delete().eq("id", p.data.id).select("id");
  if (error) return fail(dbError(error));
  if (!data?.length) return fail("Entry not found.");
  return done("Entry deleted.");
}

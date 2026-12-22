"use server";

import { z } from "zod";
import { done, dbError, fail, parseForm, type ActionState } from "@/lib/actions";
import { requireAdmin, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();

const deliveredSchema = z.object({ task_id: uuid, delivered: z.coerce.number().int().min(0).max(100000) });
export async function setDelivered(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  const p = parseForm(deliveredSchema, form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ delivered: p.data.delivered }).eq("id", p.data.task_id).select("id");
  if (error) return fail(dbError(error));
  if (!data?.length) return fail("Task not found.");
  return done("Count saved.");
}

const statusSchema = z.object({ task_id: uuid, status: z.enum(["todo", "doing", "review"]) });
/** Members and admins move a task along; approval to done goes through approve_task only. */
export async function setStatus(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  const p = parseForm(statusSchema, form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ status: p.data.status }).eq("id", p.data.task_id).select("id");
  if (error) return fail(dbError(error));
  if (!data?.length) return fail("Task not found.");
  return done("Status updated.");
}

const assignSchema = z.object({ task_id: uuid, assignee_id: z.union([uuid, z.literal("")]) });
export async function assignTask(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(assignSchema, form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ assignee_id: p.data.assignee_id || null }).eq("id", p.data.task_id);
  if (error) return fail(dbError(error));
  return done("Assignee saved.");
}

const editSchema = z.object({
  task_id: uuid,
  target: z.coerce.number().int().min(0).max(100000),
  due_date: z.union([z.iso.date(), z.literal("")]),
  priority: z.enum(["low", "normal", "high"]),
});
export async function editTask(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(editSchema, form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.from("tasks")
    .update({ target: p.data.target, due_date: p.data.due_date || null, priority: p.data.priority })
    .eq("id", p.data.task_id);
  if (error) return fail(dbError(error));
  return done("Task saved.");
}

const manualSchema = z.object({
  client_id: uuid,
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  title: z.string().trim().min(1).max(200),
  service_id: z.union([uuid, z.literal("")]),
  assignee_id: z.union([uuid, z.literal("")]),
  target: z.coerce.number().int().min(1).max(100000).default(1),
  unit: z.string().trim().max(30).default("task"),
  due_date: z.union([z.iso.date(), z.literal("")]),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
});
/** Members can add a task for themselves only (forced here and enforced by RLS). Admins pick any owner. */
export async function createManualTask(_p: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const p = parseForm(manualSchema, form);
  if ("error" in p) return fail(p.error);
  const d = p.data;
  const assignee = user.role === "admin" ? d.assignee_id || null : user.id;
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").insert({
    client_id: d.client_id, month: `${d.month}-01`, title: d.title, service_id: d.service_id || null,
    assignee_id: assignee, target: d.target, unit: d.unit || "task", due_date: d.due_date || null,
    priority: d.priority, source: "manual",
  });
  if (error) return fail(dbError(error));
  return done("Task added.");
}

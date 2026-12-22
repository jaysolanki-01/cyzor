"use server";

import { z } from "zod";
import { done, dbError, fail, parseForm, type ActionState } from "@/lib/actions";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { disconnect, getRefreshToken, setProperty } from "@/lib/integrations/service";
import { googleConfig, refreshAccessToken } from "@/lib/integrations/google-oauth";
import { listSites } from "@/lib/integrations/search-console";
import { ProviderError } from "@/lib/integrations/types";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a valid month");
const bool = z.preprocess((v) => v === "on" || v === "true", z.boolean());
const optional = (s: z.ZodString) => z.union([s, z.literal("")]).transform((v) => v || null);

// ---- Users ----
export async function inviteUser(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ email: z.email().max(254), name: z.string().trim().max(100).default("") }), form);
  if ("error" in p) return fail(p.error);
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  const { error } = await createAdminClient().auth.admin.inviteUserByEmail(p.data.email.toLowerCase(), {
    data: { name: p.data.name },
    redirectTo: site ? `${site}/auth/callback` : undefined,
  });
  if (error) return fail(error.message);
  return done(`Invite sent to ${p.data.email}.`);
}

export async function updateUser(_p: ActionState, form: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = parseForm(z.object({ id: uuid, role: z.enum(["admin", "member"]), active: bool, name: z.string().trim().min(1).max(100) }), form);
  if ("error" in p) return fail(p.error);
  if (p.data.id === me.id && (p.data.role !== "admin" || !p.data.active)) {
    return fail("You cannot remove your own admin access.");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ role: p.data.role, active: p.data.active, name: p.data.name }).eq("id", p.data.id);
  if (error) return fail(dbError(error));
  return done("User saved.");
}

// ---- Clients ----
export async function saveClient(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ id: optional(z.string()), name: z.string().trim().min(1).max(200), external_ref: optional(z.string().trim().max(100)), active: bool.default(true) }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const row = { name: p.data.name, external_ref: p.data.external_ref, active: p.data.active };
  const { error } = p.data.id ? await supabase.from("clients").update(row).eq("id", p.data.id) : await supabase.from("clients").insert(row);
  if (error) return fail(dbError(error));
  return done("Client saved.");
}

export async function attachService(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ client_id: uuid, service_id: uuid, start_month: month, end_month: z.union([month, z.literal("")]).transform((v) => v || null) }), form);
  if ("error" in p) return fail(p.error);
  if (p.data.end_month && p.data.end_month < p.data.start_month) return fail("End month cannot be before start month.");
  const supabase = await createClient();
  const { error } = await supabase.from("client_services").upsert({
    client_id: p.data.client_id, service_id: p.data.service_id,
    start_month: `${p.data.start_month}-01`, end_month: p.data.end_month ? `${p.data.end_month}-01` : null,
  });
  if (error) return fail(dbError(error));
  return done("Service saved for client.");
}

export async function detachService(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ client_id: uuid, service_id: uuid }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.from("client_services").delete().eq("client_id", p.data.client_id).eq("service_id", p.data.service_id);
  if (error) return fail(dbError(error));
  return done("Service removed. Existing tasks stay.");
}

export async function saveOverride(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ client_id: uuid, template_id: uuid, target: z.union([z.coerce.number().int().min(0).max(100000), z.literal("")]) }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = p.data.target === ""
    ? await supabase.from("client_template_overrides").delete().eq("client_id", p.data.client_id).eq("template_id", p.data.template_id)
    : await supabase.from("client_template_overrides").upsert({ client_id: p.data.client_id, template_id: p.data.template_id, target: p.data.target });
  if (error) return fail(dbError(error));
  return done(p.data.target === "" ? "Using the default target." : "Target saved for this client.");
}

/** "Generate tasks" button: safe to press more than once. */
export async function generateTasks(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ client_id: z.union([uuid, z.literal("")]), month }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_tasks", { p_client: p.data.client_id || null, p_month: `${p.data.month}-01` });
  if (error) return fail(dbError(error));
  return done(data === 0 ? "No new tasks. Everything was already generated." : `Created ${data} task${data === 1 ? "" : "s"}.`);
}

// ---- Services and templates ----
const metricSource = z.enum(["search_console", "instagram", "meta_ads", "google_ads", "none"]);
export async function saveService(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ id: optional(z.string()), key: z.string().regex(/^[a-z0-9_]+$/, "Use lowercase letters, digits and underscores"), name: z.string().trim().min(1).max(100), recurring: bool, metric_source: metricSource }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { id, ...row } = p.data;
  const { error } = id ? await supabase.from("services").update({ name: row.name, recurring: row.recurring, metric_source: row.metric_source }).eq("id", id) : await supabase.from("services").insert(row);
  if (error) return fail(dbError(error));
  return done("Service saved.");
}

export async function saveTemplate(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({
    id: optional(z.string()), service_id: uuid, title: z.string().trim().min(1).max(200),
    monthly_target: z.coerce.number().int().min(0).max(100000), unit: z.string().trim().min(1).max(30),
    sort_order: z.coerce.number().int().min(0).max(1000).default(0), default_offset_day: z.coerce.number().int().min(0).max(30).default(0),
  }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { id, ...row } = p.data;
  const { error } = id ? await supabase.from("task_templates").update(row).eq("id", id) : await supabase.from("task_templates").insert(row);
  if (error) return fail(dbError(error));
  return done("Template saved. New targets apply to tasks generated from now on.");
}

export async function deleteTemplate(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ id: uuid }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { error } = await supabase.from("task_templates").delete().eq("id", p.data.id);
  if (error) return fail(dbError(error));
  return done("Template deleted. Existing tasks stay.");
}

// ---- Inbound events ----
export async function reprocessEvent(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ id: uuid }), form);
  if ("error" in p) return fail(p.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reprocess_papr_event", { p_id: p.data.id });
  if (error) return fail(dbError(error));
  const r = data as { services_added: string[]; unknown_services: string[]; tasks_created: number };
  const left = r.unknown_services.length ? ` Still unknown: ${r.unknown_services.join(", ")}.` : "";
  return done(`Reprocessed. Added ${r.services_added.length} service(s), ${r.tasks_created} new task(s).${left}`);
}

// ---- Integrations ----
/** The property must be one the connected Google account can actually read; it is re-checked here. */
export async function selectSearchConsoleProperty(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ client_id: uuid, site_url: z.string().min(1).max(500) }), form);
  if ("error" in p) return fail(p.error);
  try {
    const found = await getRefreshToken(p.data.client_id, "search_console");
    if (!found) return fail("Connect Search Console first.");
    const sites = await listSites(await refreshAccessToken(googleConfig(), found.refreshToken));
    if (!sites.some((s) => s.siteUrl === p.data.site_url)) return fail("That property is not available to the connected Google account.");
    await setProperty(p.data.client_id, "search_console", p.data.site_url);
    return done("Property saved.");
  } catch (e) {
    return fail(e instanceof ProviderError || (e instanceof Error && e.name === "ReauthRequiredError") ? e.message : "Could not reach Google. Try again.");
  }
}

export async function disconnectSearchConsole(_p: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = parseForm(z.object({ client_id: uuid }), form);
  if ("error" in p) return fail(p.error);
  try {
    await disconnect(p.data.client_id, "search_console");
  } catch {
    return fail("Could not disconnect. Try again.");
  }
  return done("Disconnected. Metrics already saved stay.");
}

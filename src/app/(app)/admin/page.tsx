import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, inputCls } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { monthLabel } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { googleConfig, refreshAccessToken } from "@/lib/integrations/google-oauth";
import { getRefreshToken } from "@/lib/integrations/service";
import { listSites, type Site } from "@/lib/integrations/search-console";
import {
  attachService, deleteTemplate, detachService, generateTasks, inviteUser, disconnectSearchConsole, reprocessEvent, saveClient, saveOverride, saveService, saveTemplate, selectSearchConsoleProperty, updateUser,
} from "./actions";

export const metadata: Metadata = { title: "Admin" };
const TABS = [["users", "Users"], ["clients", "Clients"], ["services", "Services"], ["templates", "Templates"], ["integrations", "Integrations"], ["events", "Inbound events"]] as const;
const SOURCES = ["none", "search_console", "instagram", "meta_ads", "google_ads"] as const;

type Profile = { id: string; name: string; role: "admin" | "member"; active: boolean };
type Svc = { id: string; key: string; name: string; recurring: boolean; metric_source: string };
type Tpl = { id: string; service_id: string; title: string; monthly_target: number; unit: string; sort_order: number; default_offset_day: number };
type Client = { id: string; name: string; external_ref: string | null; active: boolean };
type Link_ = { client_id: string; service_id: string; start_month: string; end_month: string | null };
type Evt = { id: string; source: string; external_id: string; payload: unknown; processed_at: string | null; error: string | null; created_at: string };
type Integ = { client_id: string; provider: string; external_account_id: string | null; status: string; last_synced_at: string | null };
type Ovr = { client_id: string; template_id: string; target: number };

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const me = await requireAdmin();
  const params = await searchParams;
  const sel = await getSelection(params);
  const tabParam = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const tab = TABS.find(([k]) => k === tabParam)?.[0] ?? "users";
  const supabase = await createClient();
  const must = <T,>(r: { data: T | null; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as T; };

  const events = tab === "events"
    ? must(await supabase.from("inbound_events").select("id, source, external_id, payload, processed_at, error, created_at").order("created_at", { ascending: false }).limit(100).returns<Evt[]>())
    : [];
  const integrations = tab === "integrations"
    ? must(await supabase.from("integrations").select("client_id, provider, external_account_id, status, last_synced_at").returns<Integ[]>())
    : [];
  // Properties to choose from, only for connections that still need one.
  const siteChoices = new Map<string, Site[] | string>();
  for (const i of integrations.filter((x) => x.provider === "search_console" && x.status === "connected" && !x.external_account_id)) {
    try {
      const found = await getRefreshToken(i.client_id, "search_console");
      if (found) siteChoices.set(i.client_id, await listSites(await refreshAccessToken(googleConfig(), found.refreshToken)));
    } catch (e) {
      siteChoices.set(i.client_id, e instanceof Error ? e.message : "Could not list properties.");
    }
  }
  const notice = (k: string) => (Array.isArray(params[k]) ? params[k]![0] : params[k]) as string | undefined;
  const INTEGRATION_MESSAGES: Record<string, string> = {
    config: "Google is not configured on the server yet (see docs/integrations/search-console.md).",
    denied: "Google access was not granted.", expired: "The sign-in attempt expired. Start again.",
    state: "That sign-in attempt could not be verified. Start again.", failed: "Connecting failed. Check the Google settings and try again.",
    no_refresh: "Google returned no refresh token. Remove CYZOR from your Google account's third-party access list, then connect again.",
  };
  const [users, services, templates, clients, links, overrides] = await Promise.all([
    supabase.from("profiles").select("id, name, role, active").order("name").returns<Profile[]>().then(must),
    supabase.from("services").select("id, key, name, recurring, metric_source").order("name").returns<Svc[]>().then(must),
    supabase.from("task_templates").select("id, service_id, title, monthly_target, unit, sort_order, default_offset_day").order("sort_order").returns<Tpl[]>().then(must),
    supabase.from("clients").select("id, name, external_ref, active").order("name").returns<Client[]>().then(must),
    supabase.from("client_services").select("client_id, service_id, start_month, end_month").returns<Link_[]>().then(must),
    supabase.from("client_template_overrides").select("client_id, template_id, target").returns<Ovr[]>().then(must),
  ]);
  const ym = (d: string | null) => (d ? d.slice(0, 7) : "");
  const sname = (id: string) => services.find((s) => s.id === id)?.name ?? "";
  const q = (t: string) => `/admin?${new URLSearchParams({ tab: t, client: sel.client?.id ?? "", month: sel.month })}`;

  return (
    <>
      <PageTitle title="Admin" />
      <nav aria-label="Admin sections" className="mb-6 flex gap-1 overflow-x-auto">
        {TABS.map(([k, label]) => (
          <Link key={k} href={q(k)} aria-current={tab === k ? "page" : undefined}
            className={`rounded-control px-3 py-2 text-sm ${tab === k ? "bg-primary text-on-primary" : "text-muted hover:bg-card"}`}>{label}</Link>
        ))}
      </nav>

      {tab === "users" && (
        <>
          <Card className="mb-6">
            <h2 className="mb-3 text-lg">Invite a user</h2>
            <ActionForm action={inviteUser} resetOnOk className="flex flex-wrap items-end gap-3">
              <label className="text-sm">Email<input name="email" type="email" required className={`${inputCls} mt-1 block`} /></label>
              <label className="text-sm">Name<input name="name" maxLength={100} className={`${inputCls} mt-1 block`} /></label>
              <Button type="submit">Send invite</Button>
            </ActionForm>
          </Card>
          {users.length === 0 ? <EmptyState title="No users" /> : (
            <ul className="space-y-3">
              {users.map((u) => (
                <li key={u.id}>
                  <Card>
                    <ActionForm action={updateUser} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={u.id} />
                      <label className="text-sm">Name<input name="name" defaultValue={u.name} required className={`${inputCls} mt-1 block`} /></label>
                      <label className="text-sm">Role
                        <select name="role" defaultValue={u.role} className={`${inputCls} mt-1 block`}><option value="member">Member</option><option value="admin">Admin</option></select>
                      </label>
                      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
                      <Button type="submit" variant="outline">Save user{u.id === me.id ? " (you)" : ""}</Button>
                    </ActionForm>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "clients" && (
        <>
          <Card className="mb-6">
            <h2 className="mb-3 text-lg">Generate tasks</h2>
            <ActionForm action={generateTasks} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="month" value={sel.month} />
              <label className="text-sm">Client
                <select name="client_id" defaultValue={sel.client?.id ?? ""} className={`${inputCls} mt-1 block`}>
                  <option value="">All active clients</option>
                  {clients.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <p className="text-sm text-muted">for {monthLabel(sel.month)}</p>
              <Button type="submit">Generate tasks</Button>
            </ActionForm>
            <p className="mt-2 text-xs text-muted">Safe to repeat: tasks that exist are never created twice. The job also runs on the 1st of each month.</p>
          </Card>
          <Card className="mb-6">
            <h2 className="mb-3 text-lg">Add a client</h2>
            <ActionForm action={saveClient} resetOnOk className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="active" value="true" />
              <label className="text-sm">Name<input name="name" required maxLength={200} className={`${inputCls} mt-1 block`} /></label>
              <label className="text-sm">External reference<input name="external_ref" maxLength={100} className={`${inputCls} mt-1 block`} /></label>
              <Button type="submit">Add client</Button>
            </ActionForm>
          </Card>
          {clients.length === 0 ? <EmptyState title="No clients yet" /> : (
            <ul className="space-y-3">
              {clients.map((c) => {
                const mine = links.filter((l) => l.client_id === c.id);
                return (
                  <li key={c.id}>
                    <Card>
                      <ActionForm action={saveClient} className="flex flex-wrap items-end gap-3">
                        <input type="hidden" name="id" value={c.id} />
                        <label className="text-sm">Name<input name="name" defaultValue={c.name} required className={`${inputCls} mt-1 block`} /></label>
                        <label className="text-sm">External reference<input name="external_ref" defaultValue={c.external_ref ?? ""} className={`${inputCls} mt-1 block`} /></label>
                        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={c.active} /> Active</label>
                        <Button type="submit" variant="outline">Save client</Button>
                      </ActionForm>
                      <h3 className="mb-2 mt-4 text-sm">Services</h3>
                      {mine.length === 0 ? <p className="text-sm text-muted">No services yet.</p> : (
                        <ul className="mb-3 space-y-2">
                          {mine.map((l) => (
                            <li key={l.service_id} className="text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span>{sname(l.service_id)} · from {ym(l.start_month)}{l.end_month ? ` to ${ym(l.end_month)}` : ""}</span>
                                <ActionForm action={detachService}><input type="hidden" name="client_id" value={c.id} /><input type="hidden" name="service_id" value={l.service_id} /><button className="min-h-10 rounded-control border border-line px-3">Remove service</button></ActionForm>
                              </div>
                              <details className="mt-1">
                                <summary className="cursor-pointer text-xs text-muted">Targets for this client</summary>
                                <ul className="mt-2 space-y-2">
                                  {templates.filter((t) => t.service_id === l.service_id).map((t) => (
                                    <li key={t.id}>
                                      <ActionForm action={saveOverride} className="flex flex-wrap items-center gap-2">
                                        <input type="hidden" name="client_id" value={c.id} /><input type="hidden" name="template_id" value={t.id} />
                                        <span className="min-w-48 text-xs">{t.title} (default {t.monthly_target})</span>
                                        <input name="target" type="number" min={0} placeholder="Default" aria-label={`Target for ${t.title}`} defaultValue={overrides.find((o) => o.client_id === c.id && o.template_id === t.id)?.target ?? ""} className={`${inputCls} w-24`} />
                                        <Button type="submit" variant="outline">Save target</Button>
                                      </ActionForm>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            </li>
                          ))}
                        </ul>
                      )}
                      <ActionForm action={attachService} className="flex flex-wrap items-end gap-3">
                        <input type="hidden" name="client_id" value={c.id} />
                        <label className="text-sm">Service
                          <select name="service_id" className={`${inputCls} mt-1 block`}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                        </label>
                        <label className="text-sm">Start month<input name="start_month" type="month" required defaultValue={sel.month} className={`${inputCls} mt-1 block`} /></label>
                        <label className="text-sm">End month<input name="end_month" type="month" className={`${inputCls} mt-1 block`} /></label>
                        <Button type="submit" variant="outline">Add service</Button>
                      </ActionForm>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {tab === "services" && (
        <>
          <Card className="mb-6">
            <h2 className="mb-3 text-lg">Add a service</h2>
            <ServiceForm />
          </Card>
          <ul className="space-y-3">{services.map((s) => <li key={s.id}><Card><ServiceForm s={s} /></Card></li>)}</ul>
        </>
      )}

      {tab === "integrations" && (
        <>
          {notice("integration_ok") && <p role="status" className="mb-4 text-sm text-success">Connected. Now choose the Search Console property.</p>}
          {notice("integration_error") && <p role="alert" className="mb-4 text-sm text-danger">Error: {INTEGRATION_MESSAGES[notice("integration_error")!] ?? "Connecting failed."}</p>}
          <p className="mb-4 text-sm text-muted">Search Console is read-only. Connect with a Google account that can open the client&apos;s property. Values you enter by hand are never overwritten by a sync.</p>
          {clients.filter((c) => c.active).length === 0 ? <EmptyState title="No active clients" /> : (
            <ul className="space-y-3">
              {clients.filter((c) => c.active).map((c) => {
                const i = integrations.find((x) => x.client_id === c.id && x.provider === "search_console");
                const choices = siteChoices.get(c.id);
                const connected = i && i.status !== "disconnected";
                return (
                  <li key={c.id}>
                    <Card>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{c.name}: Search Console</p>
                        <span className={`rounded-full border px-3 py-1 text-xs ${i?.status === "connected" ? "border-success text-success" : i?.status === "error" ? "border-danger text-danger" : "border-line text-muted"}`}>
                          {i?.status === "connected" ? "Connected" : i?.status === "error" ? "Needs reconnecting" : "Not connected"}
                        </span>
                      </div>
                      {i?.external_account_id && <p className="mt-2 text-sm">Property: {i.external_account_id}</p>}
                      {i?.last_synced_at && <p className="mt-1 text-xs text-muted">Last synced {new Date(i.last_synced_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>}
                      {i?.status === "error" && <p className="mt-2 text-sm text-danger">Error: Google no longer accepts the saved access. Connect again.</p>}
                      {typeof choices === "string" && <p className="mt-2 text-sm text-danger">Error: {choices}</p>}
                      {Array.isArray(choices) && (choices.length === 0 ? (
                        <p className="mt-2 text-sm text-warning">The connected Google account has no Search Console properties it can read.</p>
                      ) : (
                        <ActionForm action={selectSearchConsoleProperty} className="mt-3 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="client_id" value={c.id} />
                          <label className="text-sm">Property<select name="site_url" className={`${inputCls} mt-1 block`}>{choices.map((s) => <option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl}</option>)}</select></label>
                          <Button type="submit">Save property</Button>
                        </ActionForm>
                      ))}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <a href={`/api/integrations/google/start?client=${c.id}`} className="inline-flex min-h-10 items-center rounded-control border border-line px-4 text-sm hover:bg-surface">{connected ? "Reconnect Search Console" : "Connect Search Console"}</a>
                        {connected && (
                          <ActionForm action={disconnectSearchConsole}><input type="hidden" name="client_id" value={c.id} /><Button type="submit" variant="outline">Disconnect</Button></ActionForm>
                        )}
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted">Instagram, Meta Ads and Google Ads connections are not built yet.</p>
        </>
      )}

      {tab === "events" && (
        <>
          <p className="mb-4 text-sm text-muted">Events received from PAPR, newest first. Events that need attention stay flagged until reprocessed with no problems.</p>
          {events.length === 0 ? <EmptyState title="No events yet" hint="Accepted proposals from PAPR appear here." /> : (
            <ul className="space-y-3">
              {events.map((e) => (
                <li key={e.id}>
                  <Card>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">{e.source.toUpperCase()} · {e.external_id}</p>
                      <span className={`rounded-full border px-3 py-1 text-xs ${e.error ? "border-warning text-warning" : e.processed_at ? "border-success text-success" : "border-line text-muted"}`}>
                        {e.error ? "Needs attention" : e.processed_at ? "Processed" : "Not processed"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">Received {new Date(e.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>
                    {e.error && <p className="mt-2 text-sm text-warning">{e.error}</p>}
                    <details className="mt-2"><summary className="cursor-pointer text-xs text-muted">Payload</summary><pre className="mt-2 overflow-x-auto rounded-control bg-surface p-3 text-xs">{JSON.stringify(e.payload, null, 2)}</pre></details>
                    {e.source === "papr" && (
                      <ActionForm action={reprocessEvent} className="mt-3"><input type="hidden" name="id" value={e.id} /><Button type="submit" variant="outline">Reprocess event</Button></ActionForm>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "templates" && (
        <ul className="space-y-6">
          {services.map((s) => (
            <li key={s.id}>
              <h2 className="mb-2 text-lg">{s.name} <span className="text-sm text-muted">({s.recurring ? "monthly" : "one-off"})</span></h2>
              <Card>
                <ul className="space-y-3">
                  {templates.filter((t) => t.service_id === s.id).map((t) => (
                    <li key={t.id} className="border-b border-line pb-3 last:border-0">
                      <TemplateForm serviceId={s.id} t={t} />
                      <ActionForm action={deleteTemplate} className="mt-2"><input type="hidden" name="id" value={t.id} /><button className="min-h-10 rounded-control border border-line px-3 text-sm text-danger">Delete template</button></ActionForm>
                    </li>
                  ))}
                </ul>
                <details className="mt-3"><summary className="cursor-pointer text-sm">Add a template</summary><div className="mt-2"><TemplateForm serviceId={s.id} /></div></details>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ServiceForm({ s }: { s?: Svc }) {
  return (
    <ActionForm action={saveService} resetOnOk={!s} className="flex flex-wrap items-end gap-3">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="text-sm">Key<input name="key" required defaultValue={s?.key} readOnly={!!s} pattern="[a-z0-9_]+" className={`${inputCls} mt-1 block`} /></label>
      <label className="text-sm">Name<input name="name" required defaultValue={s?.name} className={`${inputCls} mt-1 block`} /></label>
      <label className="text-sm">Results source
        <select name="metric_source" defaultValue={s?.metric_source ?? "none"} className={`${inputCls} mt-1 block`}>{SOURCES.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}</select>
      </label>
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="recurring" defaultChecked={s?.recurring ?? true} /> Recurring</label>
      <Button type="submit" variant="outline">{s ? "Save service" : "Add service"}</Button>
    </ActionForm>
  );
}

function TemplateForm({ serviceId, t }: { serviceId: string; t?: Tpl }) {
  return (
    <ActionForm action={saveTemplate} resetOnOk={!t} className="flex flex-wrap items-end gap-3">
      {t && <input type="hidden" name="id" value={t.id} />}
      <input type="hidden" name="service_id" value={serviceId} />
      <label className="text-sm">Title<input name="title" required defaultValue={t?.title} className={`${inputCls} mt-1 block`} /></label>
      <label className="text-sm">Monthly target<input name="monthly_target" type="number" min={0} required defaultValue={t?.monthly_target ?? 1} className={`${inputCls} mt-1 block w-24`} /></label>
      <label className="text-sm">Unit<input name="unit" required defaultValue={t?.unit ?? "task"} className={`${inputCls} mt-1 block w-28`} /></label>
      <label className="text-sm">Due day offset<input name="default_offset_day" type="number" min={0} max={30} defaultValue={t?.default_offset_day ?? 0} className={`${inputCls} mt-1 block w-24`} /></label>
      <label className="text-sm">Order<input name="sort_order" type="number" min={0} defaultValue={t?.sort_order ?? 0} className={`${inputCls} mt-1 block w-20`} /></label>
      <Button type="submit" variant="outline">{t ? "Save template" : "Add template"}</Button>
    </ActionForm>
  );
}

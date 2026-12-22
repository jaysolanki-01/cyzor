import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, inputCls } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { getPeople, getServiceNames, getTasks } from "@/lib/data";
import { todayIST } from "@/lib/dates";
import { STATUS_LABEL, type TaskStatus } from "@/lib/types";
import { createManualTask } from "./actions";
import { TaskCard } from "./task-card";

export const metadata: Metadata = { title: "Tasks" };
const COLUMNS: TaskStatus[] = ["todo", "doing", "review", "done"];

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requireUser();
  const params = await searchParams;
  const sel = await getSelection(params);
  if (!sel.client) return <EmptyState title="No clients yet" hint="An admin adds clients in Admin." />;

  const [allTasks, people, services] = await Promise.all([getTasks(sel.client.id, sel.month), getPeople(), getServiceNames()]);
  const filterKey = Array.isArray(params.service) ? params.service[0] : params.service;
  const filterId = [...services.entries()].find(([, s]) => s.key === filterKey)?.[0];
  const tasks = filterId ? allTasks.filter((t) => t.service_id === filterId) : allTasks;
  const isAdmin = user.role === "admin";
  const today = todayIST();
  const qs = (service?: string) => {
    const p = new URLSearchParams({ client: sel.client!.id, month: sel.month });
    if (service) p.set("service", service);
    return `/tasks?${p}`;
  };
  const presentIds = new Set(allTasks.map((t) => t.service_id).filter(Boolean) as string[]);

  return (
    <>
      <PageTitle title="Tasks" />
      <ul className="mb-4 flex flex-wrap gap-2" aria-label="Filter by service">
        <li><Link href={qs()} aria-current={!filterId ? "true" : undefined} className={`rounded-full border px-3 py-1 text-xs ${!filterId ? "border-primary bg-primary text-on-primary" : "border-line bg-card text-muted"}`}>All services</Link></li>
        {[...presentIds].map((id) => (
          <li key={id}><Link href={qs(services.get(id)?.key)} aria-current={filterId === id ? "true" : undefined} className={`rounded-full border px-3 py-1 text-xs ${filterId === id ? "border-primary bg-primary text-on-primary" : "border-line bg-card text-muted"}`}>{services.get(id)?.name}</Link></li>
        ))}
      </ul>

      <details className="mb-6 rounded-card border border-line bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Add a manual task</summary>
        <ActionForm action={createManualTask} resetOnOk className="mt-3 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="client_id" value={sel.client.id} />
          <input type="hidden" name="month" value={sel.month} />
          <label className="text-sm sm:col-span-2">Title<input name="title" required maxLength={200} className={`${inputCls} mt-1 w-full`} /></label>
          <label className="text-sm">Service
            <select name="service_id" className={`${inputCls} mt-1 w-full`}>
              <option value="">None</option>
              {sel.services.map((s) => { const id = [...services.entries()].find(([, v]) => v.key === s.key)?.[0]; return id ? <option key={id} value={id}>{s.name}</option> : null; })}
            </select>
          </label>
          {isAdmin ? (
            <label className="text-sm">Owner
              <select name="assignee_id" className={`${inputCls} mt-1 w-full`}>
                <option value="">Unassigned</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          ) : <p className="self-end text-sm text-muted">Assigned to you</p>}
          <label className="text-sm">Target<input name="target" type="number" min={1} defaultValue={1} className={`${inputCls} mt-1 w-full`} /></label>
          <label className="text-sm">Unit<input name="unit" defaultValue="task" maxLength={30} className={`${inputCls} mt-1 w-full`} /></label>
          <label className="text-sm">Due date<input name="due_date" type="date" className={`${inputCls} mt-1 w-full`} /></label>
          <label className="text-sm">Priority
            <select name="priority" defaultValue="normal" className={`${inputCls} mt-1 w-full`}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </select>
          </label>
          <div className="sm:col-span-2"><Button type="submit">Add task</Button></div>
        </ActionForm>
      </details>

      {tasks.length === 0 ? (
        <EmptyState title="No tasks for this month" hint={isAdmin ? "Generate tasks in Admin, or add a manual task." : "Tasks assigned to you appear here."} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((status) => {
            const col = tasks.filter((t) => t.status === status);
            return (
              <section key={status} aria-labelledby={`col-${status}`}>
                <h2 id={`col-${status}`} className="mb-2 text-sm">{STATUS_LABEL[status]} ({col.length})</h2>
                {col.length === 0 ? <p className="rounded-card border border-dashed border-line p-3 text-xs text-muted">Nothing here</p> : (
                  <ul className="space-y-3">
                    {col.map((t) => <TaskCard key={t.id} task={t} isAdmin={isAdmin} people={people} serviceName={t.service_id ? services.get(t.service_id)?.name : undefined} today={today} />)}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

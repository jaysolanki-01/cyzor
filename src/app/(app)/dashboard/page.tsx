import type { Metadata } from "next";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { getServiceNames, getTasks } from "@/lib/data";
import { dashboardStats } from "@/lib/dashboard";
import { monthEnd, monthLabel, monthStart, todayIST } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-heading text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const sel = await getSelection(await searchParams);
  if (!sel.client) {
    return <><PageTitle title="Dashboard" /><EmptyState title="No clients yet" hint="An admin adds clients, or they arrive when a proposal is accepted." /></>;
  }
  const supabase = await createClient();
  const [tasks, services, time] = await Promise.all([
    getTasks(sel.client.id, sel.month),
    getServiceNames(),
    supabase.from("time_entries").select("minutes, tasks!inner(client_id)")
      .eq("tasks.client_id", sel.client.id).gte("date", monthStart(sel.month)).lte("date", monthEnd(sel.month)).returns<{ minutes: number }[]>(),
  ]);
  if (time.error) throw new Error(time.error.message);
  const minutes = time.data.reduce((a, e) => a + e.minutes, 0);
  const names = new Map([...services.entries()].map(([id, s]) => [id, s.name]));
  const s = dashboardStats(tasks, names, todayIST());
  const scope = user.role === "admin" ? "all tasks" : "your tasks";

  return (
    <>
      <PageTitle title={`${sel.client.name}: ${monthLabel(sel.month)}`} />
      {tasks.length === 0 ? (
        <EmptyState title="No tasks for this month" hint={user.role === "admin" ? "Generate tasks in Admin." : "Nothing is assigned to you yet."} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">Figures cover {scope}. Only approved work counts as delivered.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Stat label="Delivery" value={s.delivery === null ? "No targets" : `${s.delivery}%`} />
            <Stat label="Open tasks" value={String(s.open)} hint={`of ${s.total}`} />
            <Stat label="Overdue" value={String(s.overdue)} />
            <Stat label="Awaiting approval" value={String(s.awaiting)} />
            <Stat label="Time logged" value={`${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`} />
          </div>
          <h2 className="mb-3 mt-8 text-lg">Progress by service</h2>
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {s.services.map((p) => (
                <li key={p.key} className="p-4">
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted">{p.approved} of {p.total} tasks approved · {p.percent === null ? "No targets" : `${p.percent}% delivered`}</span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-line" role="progressbar" aria-label={`${p.name} delivery`} aria-valuenow={p.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${p.percent ?? 0}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { ActionForm, inputCls } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { getPeople, getTasks } from "@/lib/data";
import { monthEnd, monthStart, todayIST } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { addTimeEntry, deleteTimeEntry, startTimer, stopTimer } from "./actions";

export const metadata: Metadata = { title: "Time" };
type Entry = { id: string; user_id: string; date: string; minutes: number; note: string | null; tasks: { title: string } | { title: string }[] | null };
const fmt = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
const titleOf = (t: Entry["tasks"]) => (Array.isArray(t) ? t[0]?.title : t?.title) ?? "Task";

export default async function TimePage({ searchParams }: PageProps<"/time">) {
  const user = await requireUser();
  const sel = await getSelection(await searchParams);
  const supabase = await createClient();

  const { data: running } = await supabase
    .from("time_entries").select("id, started_at, tasks(title)")
    .eq("user_id", user.id).not("started_at", "is", null).is("ended_at", null).maybeSingle()
    .overrideTypes<{ id: string; started_at: string; tasks: { title: string } | { title: string }[] | null }, { merge: false }>();

  if (!sel.client) return <><PageTitle title="Time" /><EmptyState title="No clients yet" /></>;
  const [tasks, people, entriesRes] = await Promise.all([
    getTasks(sel.client.id, sel.month),
    getPeople(),
    supabase.from("time_entries").select("id, user_id, date, minutes, note, tasks!inner(title, client_id)")
      .eq("tasks.client_id", sel.client.id).gte("date", monthStart(sel.month)).lte("date", monthEnd(sel.month))
      .gt("minutes", 0).order("date", { ascending: false }).returns<Entry[]>(),
  ]);
  if (entriesRes.error) throw new Error(entriesRes.error.message);
  const entries = entriesRes.data;
  const total = entries.reduce((a, e) => a + e.minutes, 0);
  const usable = tasks.filter((t) => t.status === "todo" || t.status === "doing");

  return (
    <>
      <PageTitle title="Time" />
      <Card className="mb-6">
        <h2 className="mb-2 text-lg">Timer</h2>
        {running ? (
          <ActionForm action={stopTimer} className="flex flex-wrap items-center gap-3">
            <p className="text-sm">Running on <strong>{titleOf(running.tasks)}</strong> since {new Date(running.started_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}</p>
            <Button type="submit">Stop timer</Button>
          </ActionForm>
        ) : usable.length === 0 ? (
          <p className="text-sm text-muted">No open tasks to time for this month.</p>
        ) : (
          <ActionForm action={startTimer} className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="timer-task">Task</label>
            <select id="timer-task" name="task_id" className={`${inputCls} min-w-60`}>
              {usable.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
            <Button type="submit">Start timer</Button>
          </ActionForm>
        )}
      </Card>

      <Card className="mb-6">
        <h2 className="mb-2 text-lg">Add time manually</h2>
        {tasks.length === 0 ? <p className="text-sm text-muted">No tasks for this month.</p> : (
          <ActionForm action={addTimeEntry} resetOnOk className="grid gap-3 sm:grid-cols-5">
            <label className="text-sm sm:col-span-2">Task
              <select name="task_id" className={`${inputCls} mt-1 w-full`}>{tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
            </label>
            <label className="text-sm">Date<input name="date" type="date" defaultValue={todayIST()} required className={`${inputCls} mt-1 w-full`} /></label>
            <label className="text-sm">Hours<input name="hours" type="number" min={0} max={24} defaultValue={0} className={`${inputCls} mt-1 w-full`} /></label>
            <label className="text-sm">Minutes<input name="minutes" type="number" min={0} max={59} defaultValue={30} className={`${inputCls} mt-1 w-full`} /></label>
            <label className="text-sm sm:col-span-4">Note<input name="note" maxLength={500} className={`${inputCls} mt-1 w-full`} /></label>
            <div className="self-end"><Button type="submit">Log time</Button></div>
          </ActionForm>
        )}
      </Card>

      <h2 className="mb-2 text-lg">Log: {fmt(total)} this month</h2>
      {entries.length === 0 ? <EmptyState title="No time logged" hint="Start a timer or add time above." /> : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                <span>{e.date} · {titleOf(e.tasks)}{user.role === "admin" ? ` · ${people.find((p) => p.id === e.user_id)?.name ?? ""}` : ""}{e.note ? ` · ${e.note}` : ""}</span>
                <span className="flex items-center gap-3">
                  {fmt(e.minutes)}
                  {e.user_id === user.id && (
                    <ActionForm action={deleteTimeEntry}><input type="hidden" name="id" value={e.id} /><button className="min-h-10 rounded-control border border-line px-3">Delete entry</button></ActionForm>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { ActionForm, inputCls } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { getPeople, getTasks } from "@/lib/data";
import { approveTask, sendBackTask } from "./actions";

export const metadata: Metadata = { title: "Approvals" };

export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  await requireAdmin();
  const sel = await getSelection(await searchParams);
  if (!sel.client) return <EmptyState title="No clients yet" />;
  const [tasks, people] = await Promise.all([getTasks(sel.client.id, sel.month), getPeople()]);
  const waiting = tasks.filter((t) => t.status === "review");
  return (
    <>
      <PageTitle title="Approvals" />
      {waiting.length === 0 ? (
        <EmptyState title="Nothing awaiting approval" hint="Submitted tasks for this client and month appear here." />
      ) : (
        <ul className="space-y-3">
          {waiting.map((t) => (
            <li key={t.id}>
              <Card>
                <p className="font-medium">{t.title}</p>
                <p className="mt-1 text-sm text-muted">
                  {t.delivered} of {t.target} {t.unit} · {people.find((p) => p.id === t.assignee_id)?.name ?? "Unassigned"}
                </p>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start">
                  <ActionForm action={approveTask}>
                    <input type="hidden" name="task_id" value={t.id} />
                    <Button type="submit">Approve task</Button>
                  </ActionForm>
                  <ActionForm action={sendBackTask} className="flex flex-1 flex-col gap-2 sm:flex-row">
                    <input type="hidden" name="task_id" value={t.id} />
                    <label className="sr-only" htmlFor={`n-${t.id}`}>Reason for sending back</label>
                    <input id={`n-${t.id}`} name="note" required maxLength={1000} placeholder="What needs to change" className={`${inputCls} flex-1`} />
                    <Button type="submit" variant="outline">Send back</Button>
                  </ActionForm>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

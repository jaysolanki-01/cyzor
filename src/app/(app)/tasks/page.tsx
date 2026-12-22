import type { Metadata } from "next";
import { EmptyState, PageTitle, Card } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { monthStart } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tasks" };
const STATUS_LABEL = { todo: "To do", doing: "In progress", review: "Awaiting approval", done: "Approved" } as const;

// Phase 1: read-only list. RLS decides which rows come back (members: own tasks only).
export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  await requireUser();
  const sel = await getSelection(await searchParams);
  if (!sel.client) return <EmptyState title="No clients yet" />;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, status, delivered, target, unit")
    .eq("client_id", sel.client.id)
    .eq("month", monthStart(sel.month))
    .order("created_at")
    .returns<{ id: string; title: string; status: string; delivered: number; target: number; unit: string }[]>();
  if (error) throw new Error(error.message);
  return (
    <>
      <PageTitle title="Tasks" />
      {data.length === 0 ? (
        <EmptyState title="No tasks for this month" hint="Tasks are generated from the client's services." />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {data.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <span>{t.title}</span>
                <span className="text-sm text-muted">{t.delivered} of {t.target} {t.unit} · {STATUS_LABEL[t.status as keyof typeof STATUS_LABEL]}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

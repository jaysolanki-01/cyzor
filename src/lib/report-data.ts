import { getTasks } from "@/lib/data";
import { addMonths, monthEnd, monthStart } from "@/lib/dates";
import { buildSnapshot, snapshotHash, type MetricRow, type ReportSnapshot, type Source } from "@/lib/report";
import { createClient } from "@/lib/supabase/server";
import type { Task } from "@/lib/types";

export type ReportRow = {
  id: string; notes: string; next_plan: string; status: "draft" | "approved";
  snapshot: ReportSnapshot | null; snapshot_hash: string | null; approved_at: string | null;
};

/** Everything needed to show, approve or export a report. Call as an admin (RLS hides data otherwise). */
export async function loadReport(clientId: string, month: string) {
  const supabase = await createClient();
  const [client, tasks, svcRes, links, metricsRes, reportRes] = await Promise.all([
    supabase.from("clients").select("id, name").eq("id", clientId).single<{ id: string; name: string }>(),
    getTasks(clientId, month),
    supabase.from("services").select("id, name, metric_source").returns<{ id: string; name: string; metric_source: string }[]>(),
    supabase.from("client_services").select("service_id, start_month, end_month").eq("client_id", clientId).returns<{ service_id: string; start_month: string; end_month: string | null }[]>(),
    supabase.from("metrics").select("source, key, month, value").eq("client_id", clientId)
      .in("month", [monthStart(addMonths(month, -1)), monthStart(month)]).returns<(Omit<MetricRow, "value"> & { value: number | string })[]>(),
    supabase.from("reports").select("id, notes, next_plan, status, snapshot, snapshot_hash, approved_at").eq("client_id", clientId).eq("month", monthStart(month)).maybeSingle<ReportRow>(),
  ]);
  for (const r of [client, svcRes, links, metricsRes, reportRes]) if (r.error) throw new Error(r.error.message);

  const services = svcRes.data!;
  const active = new Set(links.data!.filter((l) => l.start_month.slice(0, 7) <= month && (!l.end_month || l.end_month.slice(0, 7) >= month)).map((l) => l.service_id));
  const sources = [...new Set(services.filter((s) => active.has(s.id) && s.metric_source !== "none").map((s) => s.metric_source as Source))];
  const report = reportRes.data;
  const snapshot = buildSnapshot({
    clientName: client.data!.name, month, notes: report?.notes ?? "", nextPlan: report?.next_plan ?? "",
    tasks: tasks as Task[], services, sources,
    metrics: metricsRes.data!.map((m) => ({ ...m, value: Number(m.value) })),
  });
  return { client: client.data!, tasks, report, snapshot, hash: snapshotHash(snapshot), sources, monthEnd: monthEnd(month) };
}

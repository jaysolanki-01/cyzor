import { createHash } from "node:crypto";
import { deliveryPercent } from "@/lib/delivery";
import { addMonths, monthLabel } from "@/lib/dates";

export type Source = "search_console" | "instagram" | "meta_ads" | "google_ads";

type MetricDef = { key: string; label: string; lowerIsBetter?: boolean };
/**
 * Metrics entered by hand in Phase 3. These keys are a working list; the provider API
 * metric names are verified against official docs when each adapter is built (Phase 5).
 */
export const SOURCES: Record<Source, { label: string; metrics: MetricDef[] }> = {
  search_console: { label: "Search Console", metrics: [
    { key: "clicks", label: "Clicks" }, { key: "impressions", label: "Impressions" },
    { key: "ctr", label: "Click-through rate (%)" }, { key: "average_position", label: "Average position", lowerIsBetter: true },
  ] },
  instagram: { label: "Instagram", metrics: [
    { key: "followers", label: "Followers" }, { key: "reach", label: "Reach" },
    { key: "profile_visits", label: "Profile visits" }, { key: "interactions", label: "Interactions" },
  ] },
  meta_ads: { label: "Meta Ads", metrics: [
    { key: "spend", label: "Spend" }, { key: "impressions", label: "Impressions" }, { key: "clicks", label: "Clicks" },
    { key: "leads", label: "Leads" }, { key: "cost_per_lead", label: "Cost per lead", lowerIsBetter: true },
  ] },
  google_ads: { label: "Google Ads", metrics: [
    { key: "spend", label: "Spend" }, { key: "clicks", label: "Clicks" }, { key: "conversions", label: "Conversions" },
    { key: "cost_per_conversion", label: "Cost per conversion", lowerIsBetter: true },
  ] },
};

export type ReportTask = {
  title: string; service_id: string | null; status: "todo" | "doing" | "review" | "done"; target: number; delivered: number; unit: string;
};
export type ReportService = { id: string; name: string };
export type MetricRow = { source: Source; key: string; month: string; value: number };

export type ChangeWord = "Improved" | "Worse" | "No change" | "No data";
export type SnapshotMetric = { key: string; label: string; last: number | null; current: number | null; delta: number | null; change: ChangeWord; lowerIsBetter: boolean };
export type SnapshotTask = { title: string; unit: string; planned: number; delivered: number };
export type SnapshotService = { name: string; percent: number | null; tasks: SnapshotTask[] };
export type ReportSnapshot = {
  version: 1;
  client: string;
  month: string; // YYYY-MM
  monthLabel: string;
  summary: { delivery: number | null; approvedTasks: number; totalTasks: number; notes: string };
  services: SnapshotService[];
  results: { source: Source; label: string; lastMonthLabel: string; metrics: SnapshotMetric[] }[];
  openWork: { title: string; service: string; planned: number; delivered: number; unit: string }[];
  nextPlan: string;
};

export function changeOf(last: number | null, current: number | null, lowerIsBetter: boolean): { delta: number | null; change: ChangeWord } {
  if (last === null || current === null) return { delta: null, change: "No data" };
  const delta = Math.round((current - last) * 1e6) / 1e6;
  if (delta === 0) return { delta, change: "No change" };
  return { delta, change: (delta < 0) === lowerIsBetter ? "Improved" : "Worse" };
}

const OTHER = "Other work";
const byText = (a: string, b: string) => a.localeCompare(b, "en");

/**
 * Build the client-facing report data. Pure and deterministic: the same inputs always give
 * the same snapshot, which is what lets us detect "changed since approval" by hash.
 * Deliberately excludes time data, assignees, review notes and overdue flags.
 */
export function buildSnapshot(input: {
  clientName: string; month: string; notes: string; nextPlan: string;
  tasks: ReportTask[]; services: ReportService[]; sources: Source[]; metrics: MetricRow[];
}): ReportSnapshot {
  const names = new Map(input.services.map((s) => [s.id, s.name]));
  const groups = new Map<string, ReportTask[]>();
  for (const t of input.tasks) {
    const name = (t.service_id && names.get(t.service_id)) || OTHER;
    groups.set(name, [...(groups.get(name) ?? []), t]);
  }
  // Delivered counts only for admin-approved tasks.
  const counted = (t: ReportTask) => (t.status === "done" ? t.delivered : 0);

  const services: SnapshotService[] = [...groups.entries()].sort(([a], [b]) => byText(a, b)).map(([name, list]) => ({
    name,
    percent: deliveryPercent(list),
    tasks: list.map((t) => ({ title: t.title, unit: t.unit, planned: t.target, delivered: counted(t) })).sort((a, b) => byText(a.title, b.title)),
  }));

  const openWork = input.tasks.filter((t) => t.status !== "done")
    .map((t) => ({ title: t.title, service: (t.service_id && names.get(t.service_id)) || OTHER, planned: t.target, delivered: t.delivered, unit: t.unit }))
    .sort((a, b) => byText(a.service, b.service) || byText(a.title, b.title));

  const prev = addMonths(input.month, -1);
  const val = (source: Source, key: string, m: string) => input.metrics.find((x) => x.source === source && x.key === key && x.month.slice(0, 7) === m)?.value ?? null;
  const results = [...new Set(input.sources)].sort((a, b) => byText(SOURCES[a].label, SOURCES[b].label)).map((source) => ({
    source, label: SOURCES[source].label, lastMonthLabel: monthLabel(prev),
    metrics: SOURCES[source].metrics.map((m): SnapshotMetric => {
      const last = val(source, m.key, prev), current = val(source, m.key, input.month);
      return { key: m.key, label: m.label, last, current, lowerIsBetter: !!m.lowerIsBetter, ...changeOf(last, current, !!m.lowerIsBetter) };
    }),
  }));

  return {
    version: 1, client: input.clientName, month: input.month, monthLabel: monthLabel(input.month),
    summary: {
      delivery: deliveryPercent(input.tasks),
      approvedTasks: input.tasks.filter((t) => t.status === "done").length,
      totalTasks: input.tasks.length,
      notes: input.notes.trim(),
    },
    services, results, openWork, nextPlan: input.nextPlan.trim(),
  };
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
/** SHA-256 of the canonical JSON form (key order does not matter). */
export function snapshotHash(s: ReportSnapshot): string {
  return createHash("sha256").update(canonical(s)).digest("hex");
}

/** Work with delivered counts that an admin has not approved yet; it would not count in the report. */
export function unapprovedCounted(tasks: ReportTask[]): ReportTask[] {
  return tasks.filter((t) => t.status !== "done" && t.delivered > 0);
}

export type ReportState = "draft" | "approved" | "changed";
export function reportState(report: { status: "draft" | "approved"; snapshot_hash: string | null } | null, liveHash: string): ReportState {
  if (!report || report.status !== "approved") return "draft";
  return report.snapshot_hash === liveHash ? "approved" : "changed";
}
export const STATE_LABEL: Record<ReportState, string> = { draft: "Draft", approved: "Approved", changed: "Changed since approval" };

export function formatNumber(n: number | null): string {
  return n === null ? "No data" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
}
export function formatChange(m: Pick<SnapshotMetric, "delta" | "change">): string {
  if (m.delta === null) return "No data";
  const sign = m.delta > 0 ? "+" : "";
  return `${sign}${formatNumber(m.delta)} (${m.change})`;
}

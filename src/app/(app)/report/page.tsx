import type { Metadata } from "next";
import { ActionForm, inputCls } from "@/components/action-form";
import { ReportPreview } from "@/components/report-preview";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { monthLabel } from "@/lib/dates";
import { STATE_LABEL, reportState, unapprovedCounted } from "@/lib/report";
import { loadReport } from "@/lib/report-data";
import { approveReport, saveReportNotes } from "./actions";

export const metadata: Metadata = { title: "Report" };

export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  await requireAdmin();
  const sel = await getSelection(await searchParams);
  if (!sel.client) return <><PageTitle title="Report" /><EmptyState title="No clients yet" /></>;
  const { report, snapshot, hash, tasks } = await loadReport(sel.client.id, sel.month);
  const state = reportState(report, hash);
  const pending = unapprovedCounted(tasks);
  const qs = new URLSearchParams({ client: sel.client.id, month: sel.month });
  const pdf = (mode: string) => `/api/reports/pdf?${qs}&mode=${mode}`;
  const tone = state === "approved" ? "border-success text-success" : state === "changed" ? "border-warning text-warning" : "border-line text-muted";

  return (
    <>
      <PageTitle title={`Report: ${sel.client.name}, ${monthLabel(sel.month)}`}>
        <span className={`rounded-full border px-3 py-1 text-sm ${tone}`}>Status: {STATE_LABEL[state]}</span>
      </PageTitle>

      {state === "changed" && (
        <Card className="mb-4 border-warning">
          <p className="text-sm"><strong>Changed since approval.</strong> Tasks, results or notes changed after you approved this report. The approved PDF still shows the frozen version. Review the preview and approve again to update it.</p>
        </Card>
      )}

      <Card className="mb-6">
        <h2 className="mb-3 text-lg">Notes and next month&apos;s plan</h2>
        <ActionForm action={saveReportNotes} className="space-y-3">
          <input type="hidden" name="client_id" value={sel.client.id} />
          <input type="hidden" name="month" value={sel.month} />
          <label className="block text-sm">Summary notes (shown to the client)
            <textarea name="notes" rows={3} maxLength={5000} defaultValue={report?.notes ?? ""} className={`${inputCls} mt-1 w-full py-2`} />
          </label>
          <label className="block text-sm">Next month&apos;s plan
            <textarea name="next_plan" rows={3} maxLength={5000} defaultValue={report?.next_plan ?? ""} className={`${inputCls} mt-1 w-full py-2`} />
          </label>
          <Button type="submit" variant="outline">Save notes</Button>
        </ActionForm>
      </Card>

      <h2 className="mb-3 text-lg">Preview</h2>
      <ReportPreview r={snapshot} />

      <Card className="mt-6">
        <h2 className="mb-3 text-lg">Approve and download</h2>
        {pending.length > 0 && (
          <div role="alert" className="mb-4 rounded-control border border-warning p-3 text-sm">
            <p className="font-medium text-warning">Warning: {pending.length} task{pending.length === 1 ? " has" : "s have"} delivered work that is not approved.</p>
            <p className="mt-1 text-muted">Only approved work counts in the report.</p>
            <ul className="mt-2 list-disc pl-5">{pending.map((t, i) => <li key={i}>{t.title}: {t.delivered} of {t.target} {t.unit} ({t.status === "review" ? "awaiting approval" : "not submitted"})</li>)}</ul>
          </div>
        )}
        <ActionForm action={approveReport} className="space-y-3">
          <input type="hidden" name="client_id" value={sel.client.id} />
          <input type="hidden" name="month" value={sel.month} />
          <input type="hidden" name="reviewed_hash" value={hash} />
          {pending.length > 0 && (
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="acknowledge" className="mt-1" /> I understand this work will not count. Approve the report anyway.</label>
          )}
          <Button type="submit" disabled={state === "approved"}>{state === "approved" ? "Report approved" : state === "changed" ? "Approve report again" : "Approve report"}</Button>
        </ActionForm>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {report?.status === "approved" && <a className="min-h-10 rounded-control border border-line px-4 py-2" href={pdf("approved")}>Download approved PDF</a>}
          <a className="min-h-10 rounded-control border border-line px-4 py-2" href={pdf("draft")}>Download draft PDF</a>
        </div>
      </Card>
    </>
  );
}

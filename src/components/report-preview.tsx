import { formatChange, formatNumber, type ReportSnapshot } from "@/lib/report";
import { Card } from "@/components/ui/states";

/** HTML view of exactly what the PDF contains. */
export function ReportPreview({ r }: { r: ReportSnapshot }) {
  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-lg">Summary</h2>
        <p className="mt-2 text-sm">Delivery: {r.summary.delivery === null ? "No targets set" : `${r.summary.delivery}%`}</p>
        <p className="text-sm">Tasks completed: {r.summary.approvedTasks} of {r.summary.totalTasks}</p>
        {r.summary.notes && <p className="mt-2 text-sm">{r.summary.notes}</p>}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg">Planned against delivered</h2>
        {r.services.length === 0 ? <p className="text-sm text-muted">No work planned this month.</p> : r.services.map((s) => (
          <div key={s.name} className="mb-4 overflow-x-auto">
            <h3 className="mb-1 text-sm">{s.name}: {s.percent === null ? "No targets" : `${s.percent}% delivered`}</h3>
            <table className="w-full min-w-96 text-sm">
              <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Task</th><th className="font-medium">Unit</th><th className="font-medium">Planned</th><th className="font-medium">Delivered</th></tr></thead>
              <tbody>{s.tasks.map((t) => <tr key={t.title} className="border-t border-line"><td className="py-1">{t.title}</td><td>{t.unit}</td><td>{t.planned}</td><td>{t.delivered}</td></tr>)}</tbody>
            </table>
          </div>
        ))}
      </Card>

      {r.results.length > 0 && (
        <Card>
          <h2 className="mb-3 text-lg">Results</h2>
          {r.results.map((src) => (
            <div key={src.source} className="mb-4 overflow-x-auto">
              <h3 className="mb-1 text-sm">{src.label}</h3>
              <table className="w-full min-w-120 text-sm">
                <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Metric</th><th className="font-medium">{src.lastMonthLabel}</th><th className="font-medium">{r.monthLabel}</th><th className="font-medium">Change</th></tr></thead>
                <tbody>{src.metrics.map((m) => (
                  <tr key={m.key} className="border-t border-line"><td className="py-1">{m.label}{m.lowerIsBetter ? " (lower is better)" : ""}</td><td>{formatNumber(m.last)}</td><td>{formatNumber(m.current)}</td><td>{formatChange(m)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ))}
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-lg">Work still open</h2>
        {r.openWork.length === 0 ? <p className="text-sm text-muted">All planned work is complete.</p> : (
          <ul className="space-y-1 text-sm">{r.openWork.map((t, i) => <li key={i}>{t.title} · {t.service} · {t.delivered} of {t.planned} {t.unit}</li>)}</ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 text-lg">Next month&apos;s plan</h2>
        <p className="whitespace-pre-line text-sm">{r.nextPlan || "To be agreed."}</p>
      </Card>
    </div>
  );
}

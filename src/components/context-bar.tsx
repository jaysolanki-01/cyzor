"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { addMonths, currentMonthIST, isMonth, monthLabel } from "@/lib/dates";
import type { ClientRow, ServiceChip } from "@/lib/context";

/** Client and month pickers. Selection lives in the URL (?client=&month=). */
export function ContextBar({ clients, services }: { clients: ClientRow[]; services: ServiceChip[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const clientId = clients.find((c) => c.id === params.get("client"))?.id ?? clients[0]?.id ?? "";
  const rawMonth = params.get("month");
  const month = isMonth(rawMonth) ? rawMonth : currentMonthIST();

  function go(next: { client?: string; month?: string }) {
    const p = new URLSearchParams(params.toString());
    p.set("client", next.client ?? clientId);
    p.set("month", next.month ?? month);
    router.push(`${pathname}?${p.toString()}`);
  }
  const chips = services.filter((s) => s.client_id === clientId);
  const field = "min-h-10 rounded-control border border-line bg-card px-3 text-sm text-ink";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="client">Client</label>
        <select id="client" className={field} value={clientId} onChange={(e) => go({ client: e.target.value })} disabled={clients.length === 0}>
          {clients.length === 0 && <option>No clients</option>}
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button type="button" className={field} aria-label="Show previous month" onClick={() => go({ month: addMonths(month, -1) })}>Show previous</button>
        <label className="sr-only" htmlFor="month">Month</label>
        <input id="month" type="month" className={field} value={month} onChange={(e) => isMonth(e.target.value) && go({ month: e.target.value })} aria-label={`Month, ${monthLabel(month)}`} />
        <button type="button" className={field} aria-label="Show next month" onClick={() => go({ month: addMonths(month, 1) })}>Show next</button>
      </div>
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Services">
          {chips.map((s) => (
            <li key={s.key} className="rounded-full border border-line bg-card px-3 py-1 text-xs text-muted">{s.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

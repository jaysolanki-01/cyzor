import type { Metadata } from "next";
import { ActionForm, inputCls } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";
import { getSelection } from "@/lib/context";
import { addMonths, monthLabel, monthStart } from "@/lib/dates";
import { SOURCES, formatNumber } from "@/lib/report";
import { loadReport } from "@/lib/report-data";
import { createClient } from "@/lib/supabase/server";
import { saveMetrics, syncNow } from "./actions";

export const metadata: Metadata = { title: "Results" };
type M = { source: keyof typeof SOURCES; key: string; month: string; value: number | string; origin: "manual" | "api" };

export default async function ResultsPage({ searchParams }: PageProps<"/results">) {
  await requireAdmin();
  const sel = await getSelection(await searchParams);
  if (!sel.client) return <><PageTitle title="Results" /><EmptyState title="No clients yet" /></>;
  const { sources } = await loadReport(sel.client.id, sel.month);
  const supabase = await createClient();
  const { data, error } = await supabase.from("metrics").select("source, key, month, value, origin")
    .eq("client_id", sel.client.id).in("month", [monthStart(sel.month), monthStart(addMonths(sel.month, -1))]).returns<M[]>();
  if (error) throw new Error(error.message);
  const { data: integ } = await supabase.from("integrations").select("provider, external_account_id, status, last_synced_at")
    .eq("client_id", sel.client.id).returns<{ provider: string; external_account_id: string | null; status: string; last_synced_at: string | null }[]>();
  const find = (source: string, key: string, month: string) => data.find((m) => m.source === source && m.key === key && m.month.slice(0, 7) === month);
  const prev = addMonths(sel.month, -1);

  return (
    <>
      <PageTitle title={`Results: ${monthLabel(sel.month)}`} />
      {sources.length === 0 ? (
        <EmptyState title="No results sources for this client" hint="Results appear for clients with SEO, social media, Meta Ads or Google Ads services this month." />
      ) : (
        <>
        {sources.filter((src) => src === "search_console").map((src) => {
          const i = integ?.find((x) => x.provider === src);
          const ready = i?.status === "connected" && !!i.external_account_id;
          return (
            <Card key={src} className="mb-6">
              <h2 className="mb-2 text-lg">Sync {SOURCES[src].label}</h2>
              {ready ? (
                <ActionForm action={syncNow} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="client_id" value={sel.client!.id} /><input type="hidden" name="month" value={sel.month} /><input type="hidden" name="source" value={src} />
                  <Button type="submit">Sync now</Button>
                  <span className="text-xs text-muted">{i?.last_synced_at ? `Last synced ${new Date(i.last_synced_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST` : "Never synced"}</span>
                </ActionForm>
              ) : (
                <p className="text-sm text-muted">{i?.status === "error" ? "Access expired. An admin reconnects it in Admin > Integrations." : "Not connected. Enter values by hand, or connect in Admin > Integrations."}</p>
              )}
            </Card>
          );
        })}
        <ActionForm action={saveMetrics} className="space-y-6">
          <input type="hidden" name="client_id" value={sel.client.id} />
          <input type="hidden" name="month" value={sel.month} />
          {sources.map((src) => (
            <Card key={src}>
              <h2 className="mb-3 text-lg">{SOURCES[src].label}</h2>
              <ul className="space-y-3">
                {SOURCES[src].metrics.map((m) => {
                  const cur = find(src, m.key, sel.month), last = find(src, m.key, prev);
                  const id = `m-${src}-${m.key}`;
                  return (
                    <li key={m.key} className="grid items-center gap-2 sm:grid-cols-3">
                      <label htmlFor={id} className="text-sm">{m.label}{m.lowerIsBetter ? " (lower is better)" : ""}</label>
                      <input id={id} name={`m__${src}__${m.key}`} inputMode="decimal" defaultValue={cur ? String(cur.value) : ""} className={inputCls} />
                      <span className="text-xs text-muted">
                        {monthLabel(prev)}: {formatNumber(last ? Number(last.value) : null)}
                        {cur?.origin === "api" ? " · This month synced from the provider" : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
          <Button type="submit">Save results</Button>
          <p className="text-xs text-muted">Leave a field blank for no data. Values you enter by hand are never overwritten by a later sync.</p>
        </ActionForm>
        </>
      )}
    </>
  );
}

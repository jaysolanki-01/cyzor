import { createClient } from "@/lib/supabase/server";
import { parseMonth } from "@/lib/dates";

export type ClientRow = { id: string; name: string };
export type ServiceChip = { client_id: string; key: string; name: string };

export type Selection = {
  clients: ClientRow[];
  client: ClientRow | null;
  month: string; // YYYY-MM
  services: ServiceChip[]; // active services of the selected client
};

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Resolve the selected client and month from the URL (defaults: first client, current IST month). */
export async function getSelection(searchParams: Params): Promise<Selection> {
  const supabase = await createClient();
  const [{ data: clients }, { data: links }] = await Promise.all([
    supabase.from("clients").select("id, name").eq("active", true).order("name"),
    supabase.from("client_services").select("client_id, services(key, name)"),
  ]);
  const list = clients ?? [];
  const wanted = first(searchParams.client);
  const client = list.find((c) => c.id === wanted) ?? list[0] ?? null;
  const services: ServiceChip[] = (links ?? [])
    .filter((l) => l.client_id === client?.id)
    .flatMap((l) => {
      const s = Array.isArray(l.services) ? l.services[0] : l.services;
      return s ? [{ client_id: l.client_id, key: s.key, name: s.name }] : [];
    });
  return { clients: list, client, month: parseMonth(first(searchParams.month)), services };
}

import { createClient } from "@/lib/supabase/server";
import { monthStart } from "@/lib/dates";
import { TASK_COLUMNS, type Person, type Task } from "@/lib/types";

/** Tasks for a client and month. RLS limits members to their own tasks. */
export async function getTasks(clientId: string, month: string): Promise<Task[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks").select(TASK_COLUMNS)
    .eq("client_id", clientId).eq("month", monthStart(month))
    .order("due_date", { nullsFirst: false }).order("created_at")
    .returns<Task[]>();
  if (error) throw new Error(error.message);
  return data;
}

export async function getPeople(): Promise<Person[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, name").eq("active", true).order("name").returns<Person[]>();
  if (error) throw new Error(error.message);
  return data;
}

export async function getServiceNames(): Promise<Map<string, { key: string; name: string; recurring: boolean }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("services").select("id, key, name, recurring").order("name")
    .returns<{ id: string; key: string; name: string; recurring: boolean }[]>();
  if (error) throw new Error(error.message);
  return new Map(data.map((s) => [s.id, { key: s.key, name: s.name, recurring: s.recurring }]));
}

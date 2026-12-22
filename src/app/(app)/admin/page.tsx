import type { Metadata } from "next";
import { Card, EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data: users, error } = await supabase.from("profiles").select("id, name, role, active").order("name");
  if (error) throw new Error(error.message);
  return (
    <>
      <PageTitle title="Admin" />
      <h2 className="mb-3 text-lg">Users</h2>
      {users.length === 0 ? (
        <EmptyState title="No users" />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-2 p-4">
                <span>{u.name}</span>
                <span className="text-sm text-muted">{u.role}{u.active ? "" : " (inactive)"}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="mt-6 text-sm text-muted">Client, service, template and integration management arrive in the delivery phase.</p>
    </>
  );
}

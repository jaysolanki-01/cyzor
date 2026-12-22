import { Suspense } from "react";
import { ContextBar } from "@/components/context-bar";
import { Nav } from "@/components/nav";
import { Wordmark } from "@/components/wordmark";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: clients }, { data: links }] = await Promise.all([
    supabase.from("clients").select("id, name").eq("active", true).order("name"),
    supabase.from("client_services").select("client_id, services(key, name)"),
  ]);
  const services = (links ?? []).flatMap((l) => {
    const s = Array.isArray(l.services) ? l.services[0] : l.services;
    return s ? [{ client_id: l.client_id, key: s.key, name: s.name }] : [];
  });

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <Wordmark />
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-muted sm:inline">{user.name} ({user.role})</span>
              <form action="/auth/signout" method="post">
                <button className="min-h-10 rounded-control border border-line px-3 hover:bg-surface">Sign out</button>
              </form>
            </div>
          </div>
          <Suspense fallback={<div className="h-10" />}>
            <ContextBar clients={clients ?? []} services={services} />
            <Nav isAdmin={user.role === "admin"} />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:py-6">{children}</main>
      <footer className="border-t border-line p-4 text-center text-xs text-muted">CYZOR by Sarvopaya</footer>
    </div>
  );
}

import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "admin" | "member";
export type CurrentUser = { id: string; email: string | undefined; name: string; role: Role };

/** The signed-in, active user, or null. Verified with the auth server, not just the cookie. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("name, role, active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile || !profile.active) return null;
  return { id: data.user.id, email: data.user.email, name: profile.name, role: profile.role };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?error=inactive");
  return user;
}

/** Server-side admin check. The UI hiding a link is never the guard. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}

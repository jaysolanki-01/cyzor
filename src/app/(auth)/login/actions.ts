"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { classifyOtpError } from "@/lib/otp-error";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ email: z.email().max(254) });
export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

export async function requestLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase() });
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };

  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    // Invite only: never create a user from the login form.
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback` },
  });
  const outcome = classifyOtpError(error);
  if (outcome === "rate_limited") return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  if (outcome === "unavailable") return { status: "error", message: "Could not send the link. Try again in a minute, or tell an admin." };
  // Same answer for invited and unknown emails, so the form cannot be used to probe who is invited.
  return { status: "sent", message: "If this email is invited, a sign-in link is on its way." };
}

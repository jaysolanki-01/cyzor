import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { authorizeUrl, googleConfig, newPkce, OAUTH_COOKIE } from "@/lib/integrations/google-oauth";

/** Admin only. Sends the admin to Google's consent screen for one client. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const client = z.uuid().safeParse(request.nextUrl.searchParams.get("client"));
  if (!client.success) return NextResponse.json({ error: "Invalid client" }, { status: 400 });

  let url: string;
  const pkce = newPkce();
  try {
    url = authorizeUrl(googleConfig(), { state: pkce.state, challenge: pkce.challenge });
  } catch {
    return NextResponse.redirect(new URL(`/admin?tab=integrations&client=${client.data}&integration_error=config`, request.url));
  }
  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE, JSON.stringify({ state: pkce.state, verifier: pkce.verifier, client: client.data }), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/integrations/google", maxAge: 600,
  });
  return res;
}

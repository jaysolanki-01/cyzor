import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { googleConfig, OAUTH_COOKIE } from "@/lib/integrations/google-oauth";
import { getAdapter, saveConnection } from "@/lib/integrations/service";
import { ProviderError } from "@/lib/integrations/types";

const cookieSchema = z.object({ state: z.string().min(10), verifier: z.string().min(10), client: z.uuid() });

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const back = (client: string | null, result: string) => {
    const res = NextResponse.redirect(new URL(`/admin?tab=integrations${client ? `&client=${client}` : ""}&integration_${result.startsWith("ok") ? "ok" : "error"}=${result}`, request.url));
    res.cookies.delete({ name: OAUTH_COOKIE, path: "/api/integrations/google" });
    return res;
  };

  let saved: z.infer<typeof cookieSchema>;
  try {
    saved = cookieSchema.parse(JSON.parse(request.cookies.get(OAUTH_COOKIE)?.value ?? ""));
  } catch {
    return back(null, "expired");
  }
  const p = request.nextUrl.searchParams;
  if (p.get("state") !== saved.state) return back(saved.client, "state"); // possible forged request
  if (p.get("error")) return back(saved.client, "denied");
  const code = p.get("code");
  if (!code) return back(saved.client, "failed");

  try {
    const cfg = googleConfig();
    const { refreshToken } = await getAdapter("search_console").connect({ code, codeVerifier: saved.verifier, redirectUri: cfg.redirectUri });
    await saveConnection(saved.client, "search_console", refreshToken);
    return back(saved.client, "ok");
  } catch (e) {
    // Log the safe message only; adapter errors never contain tokens.
    console.error("Search Console connect failed:", e instanceof ProviderError ? e.message : "unexpected error");
    return back(saved.client, e instanceof ProviderError && e.message.includes("refresh token") ? "no_refresh" : "failed");
  }
}

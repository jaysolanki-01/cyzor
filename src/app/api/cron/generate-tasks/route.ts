import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { currentMonthIST, monthStart, todayIST } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * Vercel Cron calls this daily (see vercel.json) with `Authorization: Bearer $CRON_SECRET`.
 * Vercel schedules in UTC, so it fires daily and the handler acts only on the 1st in IST.
 * generate_tasks is idempotent, so a repeat run creates nothing. `?force=1` runs on any day.
 */
export async function GET(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const today = todayIST();
  const force = request.nextUrl.searchParams.get("force") === "1";
  if (!force && !today.endsWith("-01")) return NextResponse.json({ skipped: true, today });

  const { data, error } = await createAdminClient().rpc("generate_tasks", {
    p_client: null,
    p_month: monthStart(currentMonthIST()),
  });
  if (error) {
    console.error("generate-tasks failed", error.message);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
  return NextResponse.json({ created: data, month: currentMonthIST() });
}

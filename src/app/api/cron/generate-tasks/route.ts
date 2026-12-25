import { NextResponse, type NextRequest } from "next/server";
import { runGenerateTasks } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

/** Vercel Cron calls this daily (vercel.json) with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: NextRequest) {
  const r = await runGenerateTasks({
    secret: process.env.CRON_SECRET,
    authorization: request.headers.get("authorization"),
    now: new Date(),
    generate: async (month) => {
      const { data, error } = await createAdminClient().rpc("generate_tasks", { p_client: null, p_month: month });
      return { data, error };
    },
  });
  return NextResponse.json(r.body, { status: r.status });
}

import { timingSafeEqual } from "node:crypto";
import { currentMonthIST, monthStart } from "@/lib/dates";

export type CronResult = { status: number; body: Record<string, unknown> };

function authorised(secret: string | undefined, header: string | null): boolean {
  if (!secret) return false;
  const given = Buffer.from(header ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * Generate this month's tasks for every active client. Runs on every call: generation is
 * idempotent, so the daily schedule both creates the month's tasks on the 1st (IST) and
 * repairs a missed or failed run the next day.
 */
export async function runGenerateTasks(input: {
  secret: string | undefined;
  authorization: string | null;
  now: Date;
  generate: (month: string) => Promise<{ data: unknown; error: { message: string } | null }>;
}): Promise<CronResult> {
  if (!authorised(input.secret, input.authorization)) return { status: 401, body: { error: "Unauthorised" } };
  const month = currentMonthIST(input.now);
  const { data, error } = await input.generate(monthStart(month));
  if (error) {
    console.error("generate-tasks failed", error.message);
    return { status: 500, body: { error: "Generation failed" } };
  }
  return { status: 200, body: { created: data, month } };
}

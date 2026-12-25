import { revalidatePath } from "next/cache";
import { z, type ZodType } from "zod";

export type ActionState = { error?: string; ok?: string };

export const fail = (error: string): ActionState => ({ error });
export const done = (ok: string): ActionState => {
  revalidatePath("/", "layout");
  return { ok };
};

/** Parse form data with a Zod schema; returns the data or a user-facing error string. */
export function parseForm<T>(schema: ZodType<T>, form: FormData): { data: T } | { error: string } {
  const raw: Record<string, FormDataEntryValue> = {};
  for (const [k, v] of form.entries()) if (!k.startsWith("$ACTION")) raw[k] = v;
  const r = schema.safeParse(raw);
  if (r.success) return { data: r.data };
  const issue = r.error.issues[0];
  return { error: `${issue.path.join(".") || "Input"}: ${issue.message}` };
}

/** Friendly text for common Postgres/RLS failures. */
export function dbError(e: { message: string; code?: string }): string {
  if (e.code === "42501") return "You do not have permission to do that.";
  if (e.code === "23505") return e.message.includes("one_running") ? "Stop the running timer first." : "That already exists.";
  if (e.code === "23514") return "That value is not allowed.";
  if (e.code === "23503") return "That item is still in use.";
  return e.message;
}

/**
 * Whole number from a form field. A blank field is an error, never 0 (z.coerce.number turns "" into 0,
 * which would silently zero a target). `fallback` applies only when the field is absent from the form.
 */
export function intField(min: number, max: number, fallback?: number) {
  const base = z.string().trim().min(1, "Enter a number").transform(Number).pipe(z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(min).max(max));
  return fallback === undefined ? base : z.preprocess((v) => (v === undefined ? String(fallback) : v), base);
}

export type OtpOutcome = "sent" | "rate_limited" | "unavailable";

/**
 * Decide what the login form tells the visitor. Unknown or uninvited emails look exactly like success
 * (Supabase answers them with a 4xx because sign-up is off), so the form cannot reveal who is invited.
 * Rate limits and provider or network failures are real problems the visitor must hear about.
 */
export function classifyOtpError(error: { status?: number } | null): OtpOutcome {
  if (!error) return "sent";
  if (error.status === 429) return "rate_limited";
  if (!error.status || error.status >= 500) return "unavailable";
  return "sent";
}

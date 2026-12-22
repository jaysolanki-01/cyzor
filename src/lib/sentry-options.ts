import { scrubEvent } from "@/lib/sentry-scrub";

/** Shared Sentry options: errors only, no personal data, everything scrubbed. Inert without a DSN. */
export function sentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: <E extends object>(event: E): E => scrubEvent(event),
    beforeBreadcrumb: <B extends { category?: string }>(b: B): B | null => (b.category === "console" ? null : b),
  };
}

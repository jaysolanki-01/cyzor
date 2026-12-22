import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry-options";

export function register() {
  Sentry.init(sentryOptions());
}

// Server errors (route handlers, server actions, rendering) are reported with request context scrubbed.
export const onRequestError = Sentry.captureRequestError;

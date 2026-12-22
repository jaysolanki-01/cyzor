"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <h1>Error: something went wrong</h1>
        <p>Try again. If it keeps happening, tell an admin.{error.digest ? ` Reference: ${error.digest}` : ""}</p>
        <button onClick={reset} style={{ minHeight: 40, padding: "0 16px" }}>Retry</button>
      </body>
    </html>
  );
}

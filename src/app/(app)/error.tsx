"use client";

import { ErrorState } from "@/components/ui/states";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState message={error.digest ? `Reference: ${error.digest}` : undefined} onRetry={reset} />;
}

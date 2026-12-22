import { cn } from "@/lib/utils";

// Placeholder until the official files in reference/logos/ are added; then swap this for the supplied logo as given.
export function Wordmark({ large = false }: { large?: boolean }) {
  return (
    <div>
      <span className={cn("font-heading tracking-wide text-primary", large ? "text-4xl" : "text-xl")}>CYZOR</span>
      {large && <p className="mt-1 text-sm text-muted">Plan • Deliver • Report</p>}
    </div>
  );
}

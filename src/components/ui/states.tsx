import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-card border border-line bg-card p-4 sm:p-6", className)} {...props} />;
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl">{title}</h1>
      {children}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <Card className="py-10 text-center">
      <p className="font-heading text-lg">{title}</p>
      {hint && <p className="mx-auto mt-2 max-w-md text-sm text-muted">{hint}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </Card>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <Card role="alert" className="border-danger py-8 text-center">
      <p className="font-heading text-lg text-danger">Error: something went wrong</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">{message ?? "Try again. If it keeps happening, tell an admin."}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-4 min-h-10 rounded-control border border-line px-4 text-sm">
          Retry
        </button>
      )}
    </Card>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      <div className="h-8 w-48 animate-pulse rounded-control bg-line" />
      <div className="h-32 animate-pulse rounded-card bg-line" />
      <div className="h-32 animate-pulse rounded-card bg-line" />
    </div>
  );
}

"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { ActionState } from "@/lib/actions";

/** Form bound to a server action, showing its error or confirmation in words. */
export function ActionForm({
  action, children, className, resetOnOk = false,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
  resetOnOk?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {} as ActionState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnOk && state.ok) ref.current?.reset();
  }, [resetOnOk, state]);
  return (
    <form ref={ref} action={formAction} className={className} aria-busy={pending}>
      {children}
      {state.error && <p role="alert" className="mt-2 text-sm text-danger">Error: {state.error}</p>}
      {state.ok && <p role="status" className="mt-2 text-sm text-success">{state.ok}</p>}
    </form>
  );
}

export const inputCls = "min-h-10 rounded-control border border-line bg-card px-3 text-sm text-ink";

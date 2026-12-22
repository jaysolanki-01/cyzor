"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { requestLink, type LoginState } from "./actions";

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLink, { status: "idle" });
  return (
    <form action={action} className="space-y-4" noValidate>
      {notice && <p role="alert" className="text-sm text-danger">{notice}</p>}
      <label className="block text-sm font-medium" htmlFor="email">Work email</label>
      <input
        id="email" name="email" type="email" autoComplete="email" required
        className="min-h-11 w-full rounded-control border border-line bg-card px-3 text-ink"
      />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Sending link" : "Send sign-in link"}
      </Button>
      {state.status !== "idle" && (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-sm text-danger" : "text-sm text-success"}>
          {state.status === "error" ? "Error: " : "Sent: "}{state.message}
        </p>
      )}
    </form>
  );
}

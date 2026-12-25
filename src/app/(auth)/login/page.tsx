import type { Metadata } from "next";
import { Card } from "@/components/ui/states";
import { Wordmark } from "@/components/wordmark";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  inactive: "Your account is not active. Ask an admin for access.",
  callback: "That sign-in link is invalid or has expired. Request a new one.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  const key = Array.isArray(error) ? error[0] : error;
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 p-4">
      <Wordmark large />
      <Card>
        <h1 className="mb-1 text-xl">Sign in</h1>
        <p className="mb-6 text-sm text-muted">Access is by invitation. We email you a link.</p>
        <LoginForm notice={key ? NOTICES[key] : undefined} />
        {key === "inactive" && (
          <form action="/auth/signout" method="post" className="mt-4">
            <button className="min-h-10 rounded-control border border-line px-4 text-sm hover:bg-surface">Sign out</button>
          </form>
        )}
      </Card>
    </main>
  );
}

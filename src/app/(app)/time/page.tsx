import type { Metadata } from "next";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Time" };

export default async function Page() {
  await requireUser();
  return (
    <>
      <PageTitle title="Time" />
      <EmptyState title="Not available yet" hint="Timer and time log arrive in the delivery phase." />
    </>
  );
}

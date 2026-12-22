import type { Metadata } from "next";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Approvals" };

export default async function Page() {
  await requireAdmin();
  return (
    <>
      <PageTitle title="Approvals" />
      <EmptyState title="Not available yet" hint="Approvals arrive in the delivery phase." />
    </>
  );
}

import type { Metadata } from "next";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Results" };

export default async function Page() {
  await requireAdmin();
  return (
    <>
      <PageTitle title="Results" />
      <EmptyState title="Not available yet" hint="Metric entry arrives in the reporting phase." />
    </>
  );
}

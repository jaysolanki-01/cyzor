import type { Metadata } from "next";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Report" };

export default async function Page() {
  await requireAdmin();
  return (
    <>
      <PageTitle title="Report" />
      <EmptyState title="Not available yet" hint="Reports arrive in the reporting phase." />
    </>
  );
}

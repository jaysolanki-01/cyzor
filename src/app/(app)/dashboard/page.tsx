import type { Metadata } from "next";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { monthLabel } from "@/lib/dates";
import { getSelection } from "@/lib/context";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  await requireUser();
  const sel = await getSelection(await searchParams);
  return (
    <>
      <PageTitle title={`Dashboard${sel.client ? `: ${sel.client.name}` : ""}`} />
      {!sel.client ? (
        <EmptyState title="No clients yet" hint="An admin adds clients, or they arrive automatically when a proposal is accepted." />
      ) : (
        <EmptyState title={`Nothing to show for ${monthLabel(sel.month)}`} hint="Delivery figures arrive with the delivery phase." />
      )}
    </>
  );
}

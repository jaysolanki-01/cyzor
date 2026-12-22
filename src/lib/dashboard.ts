import { deliveryPercent } from "@/lib/delivery";
import type { Task } from "@/lib/types";

export type ServiceProgress = { key: string; name: string; percent: number | null; approved: number; total: number };
export type DashboardStats = {
  delivery: number | null; open: number; overdue: number; awaiting: number; total: number; services: ServiceProgress[];
};

/** Overdue = not approved and due before today (IST date string). Internal screens only. */
export function dashboardStats(
  tasks: Pick<Task, "service_id" | "status" | "target" | "delivered" | "due_date">[],
  serviceNames: Map<string, string>,
  today: string,
): DashboardStats {
  const groups = new Map<string, typeof tasks>();
  for (const t of tasks) {
    const k = t.service_id ?? "other";
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const services = [...groups.entries()]
    .map(([k, list]) => ({
      key: k,
      name: serviceNames.get(k) ?? "Other work",
      percent: deliveryPercent(list),
      approved: list.filter((t) => t.status === "done").length,
      total: list.length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    delivery: deliveryPercent(tasks),
    total: tasks.length,
    open: tasks.filter((t) => t.status !== "done").length,
    overdue: tasks.filter((t) => t.status !== "done" && t.due_date !== null && t.due_date < today).length,
    awaiting: tasks.filter((t) => t.status === "review").length,
    services,
  };
}

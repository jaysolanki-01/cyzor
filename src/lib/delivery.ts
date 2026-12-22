export type DeliveryTask = { target: number; delivered: number; status: "todo" | "doing" | "review" | "done" };

/**
 * Delivery percentage (0..100) = average over tasks of min(1, delivered / target).
 * Only admin-approved tasks (status 'done') count; others score 0.
 * Tasks with a zero target are ignored. Returns null when there is nothing to measure.
 */
export function deliveryPercent(tasks: DeliveryTask[]): number | null {
  const counted = tasks.filter((t) => t.target > 0);
  if (counted.length === 0) return null;
  const sum = counted.reduce((acc, t) => acc + (t.status === "done" ? Math.min(1, t.delivered / t.target) : 0), 0);
  return Math.round((sum / counted.length) * 100);
}

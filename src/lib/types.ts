export type TaskStatus = "todo" | "doing" | "review" | "done";
export type Task = {
  id: string; client_id: string; service_id: string | null; title: string; assignee_id: string | null;
  due_date: string | null; priority: "low" | "normal" | "high"; status: TaskStatus;
  target: number; delivered: number; unit: string; source: "auto" | "manual"; review_note: string | null;
};
export const TASK_COLUMNS = "id, client_id, service_id, title, assignee_id, due_date, priority, status, target, delivered, unit, source, review_note";
export type Person = { id: string; name: string };
export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do", doing: "In progress", review: "Awaiting approval", done: "Approved",
};

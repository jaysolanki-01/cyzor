import { ActionForm, inputCls } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { STATUS_LABEL, type Person, type Task } from "@/lib/types";
import { startTimer } from "../time/actions";
import { assignTask, editTask, setDelivered, setStatus } from "./actions";

const PRIORITY_LABEL = { low: "Low priority", normal: "Normal priority", high: "High priority" } as const;

export function TaskCard({ task, isAdmin, people, serviceName, today }: {
  task: Task; isAdmin: boolean; people: Person[]; serviceName?: string; today: string;
}) {
  const overdue = task.status !== "done" && task.due_date !== null && task.due_date < today;
  const locked = task.status === "review" || task.status === "done";
  const assignee = people.find((p) => p.id === task.assignee_id)?.name;
  return (
    <li className="rounded-card border border-line bg-card p-3 text-sm">
      <p className="font-medium">{task.title}</p>
      <p className="mt-1 text-muted">
        {task.delivered} of {task.target} {task.unit}
        {serviceName ? ` · ${serviceName}` : ""}
      </p>
      <p className="mt-1 text-xs text-muted">
        {task.due_date ? `Due ${task.due_date}` : "No due date"}{overdue ? " · Overdue" : ""} · {PRIORITY_LABEL[task.priority]}
        {assignee ? ` · ${assignee}` : isAdmin ? " · Unassigned" : ""}
      </p>
      {task.review_note && task.status === "doing" && (
        <p className="mt-2 rounded-control border border-warning p-2 text-xs text-warning">Sent back: {task.review_note}</p>
      )}

      {!locked && (
        <div className="mt-3 space-y-2">
          <ActionForm action={setDelivered} className="flex items-center gap-2">
            <input type="hidden" name="task_id" value={task.id} />
            <label className="sr-only" htmlFor={`d-${task.id}`}>Delivered count</label>
            <input id={`d-${task.id}`} name="delivered" type="number" min={0} defaultValue={task.delivered} className={`${inputCls} w-20`} />
            <Button type="submit" variant="outline">Save count</Button>
          </ActionForm>
          <div className="flex flex-wrap gap-2">
            {task.status === "todo" && (
              <ActionForm action={setStatus}><input type="hidden" name="task_id" value={task.id} /><input type="hidden" name="status" value="doing" /><Button type="submit">Start task</Button></ActionForm>
            )}
            {task.status === "doing" && (
              <ActionForm action={setStatus}><input type="hidden" name="task_id" value={task.id} /><input type="hidden" name="status" value="review" /><Button type="submit">Submit for approval</Button></ActionForm>
            )}
            {task.assignee_id && (
              <ActionForm action={startTimer}><input type="hidden" name="task_id" value={task.id} /><Button type="submit" variant="ghost">Start timer</Button></ActionForm>
            )}
          </div>
        </div>
      )}
      {task.status === "review" && <p className="mt-3 text-xs text-muted">{STATUS_LABEL.review}. An admin will approve or send it back.</p>}

      {isAdmin && (
        <details className="mt-3 border-t border-line pt-2">
          <summary className="cursor-pointer text-xs text-muted">Edit task</summary>
          <ActionForm action={assignTask} className="mt-2 flex items-center gap-2">
            <input type="hidden" name="task_id" value={task.id} />
            <label className="sr-only" htmlFor={`a-${task.id}`}>Assignee</label>
            <select id={`a-${task.id}`} name="assignee_id" defaultValue={task.assignee_id ?? ""} className={inputCls}>
              <option value="">Unassigned</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <Button type="submit" variant="outline">Save assignee</Button>
          </ActionForm>
          <ActionForm action={editTask} className="mt-2 flex flex-wrap items-center gap-2">
            <input type="hidden" name="task_id" value={task.id} />
            <label className="text-xs">Target <input name="target" type="number" min={0} defaultValue={task.target} className={`${inputCls} w-20`} /></label>
            <label className="text-xs">Due <input name="due_date" type="date" defaultValue={task.due_date ?? ""} className={inputCls} /></label>
            <label className="text-xs">Priority
              <select name="priority" defaultValue={task.priority} className={inputCls}>
                <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
              </select>
            </label>
            <Button type="submit" variant="outline">Save task</Button>
          </ActionForm>
        </details>
      )}
    </li>
  );
}

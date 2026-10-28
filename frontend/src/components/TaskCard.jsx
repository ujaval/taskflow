const NEXT = { todo: "in_progress", in_progress: "done" };
const PREV = { in_progress: "todo", done: "in_progress" };
const TODAY = new Date().toISOString().slice(0, 10);

export default function TaskCard({ task, onUpdate, onDelete }) {
  const overdue = task.due_date && task.status !== "done" && task.due_date < TODAY;

  return (
    <article className={`task priority-${task.priority}`}>
      <div className="task-head">
        <strong>{task.title}</strong>
        <button className="icon" title="Delete" onClick={() => onDelete(task.id)}>
          ×
        </button>
      </div>
      {task.description && <p className="small">{task.description}</p>}
      <div className="task-meta">
        <select
          value={task.priority}
          onChange={(e) => onUpdate(task.id, { priority: e.target.value })}
          aria-label="Priority"
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
        {task.due_date && <span className={overdue ? "error small" : "muted small"}>Due {task.due_date}</span>}
        <span className="spacer" />
        {PREV[task.status] && (
          <button className="icon" title="Move back" onClick={() => onUpdate(task.id, { status: PREV[task.status] })}>
            ←
          </button>
        )}
        {NEXT[task.status] && (
          <button className="icon" title="Move forward" onClick={() => onUpdate(task.id, { status: NEXT[task.status] })}>
            →
          </button>
        )}
      </div>
    </article>
  );
}

import { useState } from "react";

const EMPTY = { title: "", priority: "medium", due_date: "" };

export default function NewTaskForm({ onAdd }) {
  const [form, setForm] = useState(EMPTY);

  async function submit(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    await onAdd({ ...form, due_date: form.due_date || null });
    setForm(EMPTY);
  }

  return (
    <form className="card new-task" onSubmit={submit}>
      <input
        placeholder="Add a task…"
        value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
      />
      <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
      </select>
      <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
      <button className="primary">Add</button>
    </form>
  );
}

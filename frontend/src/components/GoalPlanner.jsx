import { useState } from "react";
import { api } from "../api.js";

const addDays = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export default function GoalPlanner({ onAdd }) {
  const [goal, setGoal] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function plan(e) {
    e.preventDefault();
    if (!goal.trim()) return;
    setBusy(true);
    setError("");
    try {
      const tasks = await api.breakdown(goal);
      setSuggestions(tasks);
      setPicked(new Set(tasks.map((_, i) => i)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    for (const [i, t] of suggestions.entries()) {
      if (!picked.has(i)) continue;
      await onAdd({ title: t.title, description: t.description, priority: t.priority, due_date: addDays(t.due_in_days) });
    }
    setSuggestions([]);
    setGoal("");
  }

  const toggle = (i) => {
    const next = new Set(picked);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setPicked(next);
  };

  return (
    <section className="card">
      <h2>✨ Plan a goal</h2>
      <p className="muted small">Describe a goal and Claude will break it into tasks.</p>
      <form onSubmit={plan} className="stack">
        <textarea
          rows={2}
          placeholder="e.g. Launch a personal portfolio website by next month"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
        />
        <button className="primary" disabled={busy}>
          {busy ? "Thinking…" : "Break it down"}
        </button>
      </form>
      {error && <p className="error small">{error}</p>}
      {suggestions.length > 0 && (
        <div className="stack">
          {suggestions.map((t, i) => (
            <label key={i} className="suggestion">
              <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} />
              <span>
                <strong>{t.title}</strong> <span className={`tag ${t.priority}`}>{t.priority}</span>
                <br />
                <span className="muted small">
                  {t.description} · due {addDays(t.due_in_days)}
                </span>
              </span>
            </label>
          ))}
          <button className="primary" onClick={save} disabled={picked.size === 0}>
            Add {picked.size} task{picked.size === 1 ? "" : "s"}
          </button>
        </div>
      )}
    </section>
  );
}

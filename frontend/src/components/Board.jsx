import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { AI_URL, api, getToken } from "../api.js";
import TaskCard from "./TaskCard.jsx";
import NewTaskForm from "./NewTaskForm.jsx";
import GoalPlanner from "./GoalPlanner.jsx";
import ChatPanel from "./ChatPanel.jsx";

const COLUMNS = [
  { status: "todo", title: "To do" },
  { status: "in_progress", title: "In progress" },
  { status: "done", title: "Done" },
];

// Insert or replace by id, so a change arriving both from our own request and
// from the realtime socket only appears once.
const upsert = (list, task) =>
  list.some((t) => t.id === task.id) ? list.map((t) => (t.id === task.id ? task : t)) : [...list, task];

export default function Board({ user, onLogout }) {
  const [tasks, setTasks] = useState([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.tasks().then(setTasks).catch((err) => setError(err.message));

    // Realtime: Laravel -> Node -> Socket.IO -> every open tab of this user.
    const socket = io(AI_URL, { auth: { token: getToken() } });
    socket.on("connect", () => setLive(true));
    socket.on("disconnect", () => setLive(false));
    socket.on("connect_error", () => setLive(false));
    socket.on("task.created", (task) => setTasks((list) => upsert(list, task)));
    socket.on("task.updated", (task) => setTasks((list) => upsert(list, task)));
    socket.on("task.deleted", ({ id }) => setTasks((list) => list.filter((t) => t.id !== id)));
    return () => socket.disconnect();
  }, []);

  async function run(action) {
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  }

  const add = (task) =>
    run(async () => {
      const saved = await api.createTask(task);
      setTasks((list) => upsert(list, saved));
    });
  const update = (id, changes) =>
    run(async () => {
      const saved = await api.updateTask(id, changes);
      setTasks((list) => upsert(list, saved));
    });
  const remove = (id) =>
    run(async () => {
      await api.deleteTask(id);
      setTasks((list) => list.filter((t) => t.id !== id));
    });

  return (
    <div className="app">
      <header>
        <h1>
          Task<span className="accent">Flow</span>
        </h1>
        <span className={`pill ${live ? "live" : ""}`} title="Realtime connection to the AI service">
          {live ? "● Live" : "○ Offline"}
        </span>
        <span className="spacer" />
        <span className="muted">{user.name}</span>
        <button onClick={onLogout}>Log out</button>
      </header>

      {error && <p className="error banner">{error}</p>}

      <div className="layout">
        <main>
          <NewTaskForm onAdd={add} />
          <div className="columns">
            {COLUMNS.map((col) => {
              const items = tasks.filter((t) => t.status === col.status);
              return (
                <section key={col.status} className="column">
                  <h2>
                    {col.title} <span className="count">{items.length}</span>
                  </h2>
                  {items.map((task) => (
                    <TaskCard key={task.id} task={task} onUpdate={update} onDelete={remove} />
                  ))}
                  {items.length === 0 && <p className="muted small">Nothing here.</p>}
                </section>
              );
            })}
          </div>
        </main>

        <aside>
          <GoalPlanner onAdd={add} />
          <ChatPanel />
        </aside>
      </div>
    </div>
  );
}

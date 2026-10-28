import { useEffect, useRef, useState } from "react";
import { api, streamChat } from "../api.js";

const TOOL_LABELS = {
  list_tasks: "Reading your tasks",
  create_task: "Creating a task",
  update_task: "Updating a task",
};

export default function ChatPanel() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Updates the last (assistant) message in place while it streams.
  const patchLast = (fn) => setMessages((list) => [...list.slice(0, -1), fn(list[list.length - 1])]);

  async function send(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setMessages((list) => [...list, { role: "user", text }, { role: "assistant", text: "", notes: [] }]);

    try {
      await streamChat(text, (event) => {
        if (event.type === "text") patchLast((m) => ({ ...m, text: m.text + event.text }));
        if (event.type === "tool") patchLast((m) => ({ ...m, notes: [...m.notes, TOOL_LABELS[event.name] ?? event.name] }));
        if (event.type === "error") patchLast((m) => ({ ...m, error: event.message }));
      });
    } catch (err) {
      patchLast((m) => ({ ...m, error: err.message }));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    await api.resetChat().catch(() => {});
    setMessages([]);
  }

  return (
    <section className="card chat">
      <div className="chat-head">
        <h2>💬 Assistant</h2>
        <button className="link" onClick={reset} disabled={busy}>
          New chat
        </button>
      </div>
      <div className="chat-log">
        {messages.length === 0 && (
          <p className="muted small">
            Try: “What should I focus on today?” or “Mark the design task as done and add a review task for Friday.”
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.notes?.map((n, j) => (
              <div key={j} className="note">
                ⚙ {n}…
              </div>
            ))}
            {m.text || (busy && i === messages.length - 1 && !m.error ? <span className="muted">…</span> : null)}
            {m.error && <div className="error small">{m.error}</div>}
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <form className="chat-input" onSubmit={send}>
        <input placeholder="Ask about your tasks…" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="primary" disabled={busy}>
          Send
        </button>
      </form>
    </section>
  );
}

const API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000/api";
export const AI_URL = import.meta.env.VITE_AI_URL ?? "http://localhost:4000";

let token = localStorage.getItem("token");

export const getToken = () => token;
export function setToken(value) {
  token = value;
  if (value) localStorage.setItem("token", value);
  else localStorage.removeItem("token");
}

async function request(base, path, { method = "GET", body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Laravel validation errors -> first message; otherwise the generic message.
    const first = data.errors && Object.values(data.errors)[0]?.[0];
    const err = new Error(first ?? data.message ?? `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  register: (body) => request(API_URL, "/register", { method: "POST", body }),
  login: (body) => request(API_URL, "/login", { method: "POST", body }),
  logout: () => request(API_URL, "/logout", { method: "POST" }),
  me: () => request(API_URL, "/user"),
  tasks: () => request(API_URL, "/tasks").then((r) => r.data),
  createTask: (body) => request(API_URL, "/tasks", { method: "POST", body }).then((r) => r.data),
  updateTask: (id, body) =>
    request(API_URL, `/tasks/${id}`, { method: "PATCH", body }).then((r) => r.data),
  deleteTask: (id) => request(API_URL, `/tasks/${id}`, { method: "DELETE" }),

  breakdown: (goal) =>
    request(AI_URL, "/ai/breakdown", { method: "POST", body: { goal } }).then((r) => r.tasks),
  resetChat: () => request(AI_URL, "/ai/chat", { method: "DELETE" }),
};

/** Sends a chat message and calls onEvent for each streamed server event. */
export async function streamChat(message, onEvent) {
  const res = await fetch(`${AI_URL}/ai/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message }),
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message ?? `Chat failed (${res.status})`);
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const frames = buffer.split("\n\n");
    buffer = frames.pop();
    for (const frame of frames) {
      if (frame.startsWith("data: ")) onEvent(JSON.parse(frame.slice(6)));
    }
  }
}

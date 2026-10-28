// Thin client for the Laravel API. Every call forwards the end user's Sanctum
// token, so Laravel stays the single source of truth for auth and data.

const LARAVEL_URL = process.env.LARAVEL_URL ?? "http://127.0.0.1:8000";

export class LaravelError extends Error {
  constructor(status, body) {
    super(`Laravel responded ${status}: ${JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}

async function call(token, method, path, body) {
  const res = await fetch(`${LARAVEL_URL}/api${path}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new LaravelError(res.status, data);
  return data;
}

export const laravel = {
  me: (token) => call(token, "GET", "/user"),
  listTasks: (token) => call(token, "GET", "/tasks").then((r) => r.data),
  createTask: (token, task) => call(token, "POST", "/tasks", task).then((r) => r.data),
  updateTask: (token, id, changes) =>
    call(token, "PATCH", `/tasks/${id}`, changes).then((r) => r.data),
};

/** Extracts the bearer token from an Authorization header, or null. */
export function bearer(header) {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? "");
  return match ? match[1] : null;
}

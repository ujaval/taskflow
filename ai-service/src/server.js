import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import Anthropic from "@anthropic-ai/sdk";
import { laravel, bearer, LaravelError } from "./laravel.js";
import { breakdownGoal, chat, resetConversation } from "./ai.js";

const PORT = Number(process.env.PORT ?? 4000);
const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://localhost:5173";
const INTERNAL_SECRET = process.env.INTERNAL_SECRET;

const app = express();
app.use(cors({ origin: FRONTEND_URL }));
app.use(express.json({ limit: "1mb" }));

// Resolve the user from their Laravel token; 401 if Laravel rejects it.
async function auth(req, res, next) {
  const token = bearer(req.headers.authorization);
  if (!token) return res.status(401).json({ message: "Missing bearer token" });
  try {
    req.user = await laravel.me(token);
    req.token = token;
    next();
  } catch (err) {
    if (err instanceof LaravelError && err.status === 401) {
      return res.status(401).json({ message: "Invalid token" });
    }
    next(err);
  }
}

app.get("/health", (_req, res) => res.json({ ok: true }));

// POST /ai/breakdown { goal } -> { tasks: [...] }  (suggestions only; the
// frontend lets the user pick which ones to save through Laravel)
app.post("/ai/breakdown", auth, async (req, res, next) => {
  const goal = String(req.body?.goal ?? "").trim();
  if (!goal) return res.status(422).json({ message: "goal is required" });
  try {
    res.json({ tasks: await breakdownGoal(goal) });
  } catch (err) {
    next(err);
  }
});

// POST /ai/chat { message } -> text/event-stream of assistant events
app.post("/ai/chat", auth, async (req, res) => {
  const message = String(req.body?.message ?? "").trim();
  if (!message) return res.status(422).json({ message: "message is required" });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const emit = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);

  try {
    await chat({ userId: req.user.id, token: req.token, message, emit });
  } catch (err) {
    console.error(err);
    emit({ type: "error", message: describeError(err) });
  }
  res.end();
});

app.delete("/ai/chat", auth, (req, res) => {
  resetConversation(req.user.id);
  res.status(204).end();
});

// Laravel calls this whenever a task changes, so open browsers update live.
app.post("/internal/events", (req, res) => {
  if (!INTERNAL_SECRET || req.get("X-Internal-Secret") !== INTERNAL_SECRET) {
    return res.status(403).json({ message: "Forbidden" });
  }
  const { user_id, event, payload } = req.body ?? {};
  io.to(`user:${user_id}`).emit(event, payload);
  res.status(202).json({ ok: true });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: describeError(err) });
});

function describeError(err) {
  if (
    err instanceof Anthropic.AuthenticationError ||
    /Could not resolve authentication/.test(err?.message ?? "")
  ) {
    return "AI is not configured: set ANTHROPIC_API_KEY in ai-service/.env.";
  }
  if (err instanceof Anthropic.RateLimitError) return "AI is busy right now, please retry in a moment.";
  if (err instanceof Anthropic.APIError) return `AI request failed (${err.status ?? "network"}).`;
  return "Something went wrong.";
}

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: FRONTEND_URL } });

// Sockets authenticate with the same Laravel token and join a per-user room.
io.use(async (socket, next) => {
  try {
    socket.data.user = await laravel.me(socket.handshake.auth?.token);
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});
io.on("connection", (socket) => socket.join(`user:${socket.data.user.id}`));

server.listen(PORT, () => console.log(`AI service listening on http://localhost:${PORT}`));

# TaskFlow

AI-assisted task management built with **Laravel**, **Node.js**, **React** and **Claude**.

```
 React (Vite, :5173) ──REST──▶ Laravel API (:8000) ── SQLite
        │  ▲                        │ task created/updated/deleted
        │  └──── Socket.IO ◀────────┤ (POST /internal/events)
        └──── SSE / REST ───▶ Node AI service (:4000) ──▶ Claude API
                                    └─ calls Laravel with the user's token
```

| Part | Folder | Responsibility |
|---|---|---|
| Laravel 13 API | `backend/` | Users, Sanctum token auth, tasks CRUD, notifies the Node service on every task change |
| Node.js service | `ai-service/` | Claude integration (goal breakdown, streaming chat assistant with tools), Socket.IO realtime |
| React 19 SPA | `frontend/` | Login, kanban board, "Plan a goal", assistant chat |

## AI features

- **Plan a goal**: describe a goal and Claude returns 3–8 structured subtasks (title, description, priority, due date). You pick which ones to add.
- **Assistant chat**: streams its replies. It can **read, create and update your tasks** through tool calls (for example "mark the README task done and add a review task for Friday"). Every change goes through Laravel, so the board updates live.
- Uses `claude-opus-5-5` with server-side refusal fallback. You can change the model with `CLAUDE_MODEL` in `ai-service/.env`.

## Setup (first time)

Requirements: PHP 8.3+, Composer, Node 20+.

1. **Add your Claude API key.** Get one at https://platform.claude.com/, then in `ai-service/.env` uncomment and set:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
2. If you cloned this fresh rather than using the generated folder:
   ```bash
   cd backend && composer install && cp .env.example .env && php artisan key:generate && php artisan migrate
   cd ../ai-service && npm install && cp .env.example .env
   cd ../frontend && npm install && cp .env.example .env
   ```
   Set the same random value for `AI_SERVICE_SECRET` (in `backend/.env`) and `INTERNAL_SECRET` (in `ai-service/.env`).

## Running with Docker

Requirements: Docker with Compose.

```bash
cp .env.example .env   # then set INTERNAL_SECRET and ANTHROPIC_API_KEY
docker compose up --build
```

Then open http://localhost:5173. The ports match the local setup: the API on `:8000` and the AI service on `:4000`. The SQLite database and the generated Laravel app key are kept in the `backend-data` volume. `docker compose down -v` removes them.

## Deploying to Render

Render doesn't run `docker-compose.yml`, so `render.yaml` defines the three services as separate Docker web services, each built from its own folder.

1. In Render, choose **New → Blueprint** and select this repo.
2. Enter `ANTHROPIC_API_KEY`. Leave the URL variables blank for now. The shared secret is generated for you.
3. When the services are created, copy their `onrender.com` URLs and fill in `APP_URL`, `AI_SERVICE_URL`, `LARAVEL_URL`, `FRONTEND_URL`, `VITE_API_URL` (with `/api` at the end) and `VITE_AI_URL`. Then redeploy all three. The frontend needs this because Vite builds the URLs into the bundle.

On the free plan the disk isn't persistent, so the SQLite database is reset on every deploy or restart. To keep data, switch `taskflow-api` to a paid plan and attach a disk at `/app/database/data`.

## Running

Open three terminals:

```bash
cd backend && php artisan serve
```

```bash
cd ai-service && npm run dev
```

```bash
cd frontend && npm run dev
```

Then open http://localhost:5173 and register an account.

## API overview

Laravel (`/api`, bearer token required except register/login):

| Method | Path | |
|---|---|---|
| POST | `/register`, `/login` | returns `{ user, token }` |
| POST | `/logout` | |
| GET | `/user` | current user |
| GET/POST | `/tasks` | list / create |
| GET/PATCH/DELETE | `/tasks/{id}` | show / update / delete |

Node AI service (same bearer token):

| Method | Path | |
|---|---|---|
| POST | `/ai/breakdown` `{ goal }` | `{ tasks: [...] }` suggestions |
| POST | `/ai/chat` `{ message }` | `text/event-stream` of `text` / `tool` / `error` / `done` events |
| DELETE | `/ai/chat` | start a new conversation |
| POST | `/internal/events` | Laravel → Node only (`X-Internal-Secret` header) |

## Notes and next steps

- Chat history is kept in memory in the Node service, so it resets when the service restarts. To keep it, store it in a database (for example a `conversations` table in Laravel).
- Laravel stays the single source of truth: the Node service never touches the database and acts with the user's own token.

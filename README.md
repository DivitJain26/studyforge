# StudyForge

An AI study and exam-prep platform. Students upload their own material (PDF, PPT/PPTX, DOCX, notes, past question papers) and the AI turns it into MCQs, timed practice tests, flashcards, summaries, topic explanations, a personalised study plan and recommendations. A gamified dashboard (streaks, XP, levels, badges, daily goals) and analytics keep track of progress.

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS 4, TanStack Query, Recharts
- **Backend:** five Django + Django REST Framework microservices
- **Database:** MongoDB (one database per service, files in GridFS)
- **AI:** Claude (Anthropic API) by default, OpenAI as an alternative, and an offline demo mode that needs no key

## Contents

1. [Architecture](#architecture)
2. [Run it locally](#run-it-locally)
3. [Configuration](#configuration)
4. [AI providers and demo mode](#ai-providers-and-demo-mode)
5. [How the gamification works](#how-the-gamification-works)
6. [API reference](#api-reference)
7. [Run with Docker Compose](#run-with-docker-compose)
8. [Deploy to Vercel](#deploy-to-vercel)
9. [Troubleshooting](#troubleshooting)
10. [Security notes](#security-notes)

## Architecture

```mermaid
flowchart LR
    browser["React SPA"] --> gateway["API gateway<br/>Vite proxy / nginx / Vercel"]
    gateway -->|/api/auth| auth["auth-service :8001"]
    gateway -->|/api/documents| docs["document-service :8002"]
    gateway -->|/api/ai| ai["ai-service :8003"]
    gateway -->|/api/study| study["study-service :8004"]
    gateway -->|/api/progress| progress["progress-service :8005"]

    study -->|generate MCQs / flashcards| ai
    ai -->|document text| docs
    ai -->|performance snapshot| progress
    docs -->|events| progress
    ai -->|events| progress
    study -->|events| progress

    ai --> llm["Claude / OpenAI"]
    auth --> m1[("studyforge_auth")]
    docs --> m2[("studyforge_documents<br/>+ GridFS")]
    ai --> m3[("studyforge_ai")]
    study --> m4[("studyforge_study")]
    progress --> m5[("studyforge_progress")]
```

| Service | Port | Owns | Responsibilities |
|---|---|---|---|
| `auth-service` | 8001 | users, refresh tokens | Sign up, sign in, logout, token refresh, profile |
| `document-service` | 8002 | documents, uploaded files | Upload, text extraction (PDF, PPTX, PPT, DOCX, TXT, MD), storage in GridFS |
| `ai-service` | 8003 | summaries, explanations, study plans, recommendations | Every call to the language model; prompts, output schemas, validation |
| `study-service` | 8004 | quizzes, attempts, flashcard decks | Quiz generation and grading, practice tests, spaced-repetition scheduling |
| `progress-service` | 8005 | profiles, daily stats, events | XP, levels, streaks, daily goals, achievements, dashboard and analytics |

How the services stay independent:

- **Each service is its own Django project** with its own MongoDB database and its own `requirements.txt`. Any one of them can be deployed, scaled or replaced alone.
- **Authentication is stateless.** `auth-service` signs short-lived JWT access tokens; every other service verifies them locally with the shared `JWT_SECRET`, so no service calls another just to authenticate a request. Refresh tokens are single-use, rotated on every refresh and revoked on logout.
- **Service-to-service calls** are plain HTTP. When a service acts for a student it forwards the student's token (so ownership checks still apply). Progress events use a separate internal key (`INTERNAL_SERVICE_KEY`) on an endpoint that end users cannot call.
- **The gateway is just routing.** The browser calls `/api/<service>/...` on one origin. In development the Vite dev server proxies each prefix; in Docker an nginx container does; on Vercel each service has its own URL.
- `backend/*/core/` is a small shared kit (JWT verification, MongoDB client, error format, service client). It is copied into each service on purpose, so a service folder is self-contained and deployable on its own.

```
studyforge/
├── .env.example              backend configuration template
├── docker-compose.yml        full stack in containers
├── gateway/                  nginx gateway + static frontend image
├── backend/
│   ├── run_all.py            starts all five services locally
│   ├── smoke_test.py         end-to-end test of every API
│   ├── requirements.txt      all services' dependencies (local dev)
│   ├── auth-service/         accounts/
│   ├── document-service/     documents/
│   ├── ai-service/           tutor/   (llm.py, prompts.py, schemas.py, tasks.py, mock.py)
│   ├── study-service/        study/   (views.py, srs.py)
│   └── progress-service/     progress/ (rules.py, engine.py, analytics.py)
└── frontend/
    └── src/
        ├── lib/              API client, types, helpers
        ├── context/          auth and theme
        ├── components/       UI kit, charts, layout
        └── pages/            one file per page
```

## Run it locally

### Prerequisites

- **Python 3.12 or newer**
- **Node.js 20.19 or newer** (22 recommended)
- **MongoDB 6 or newer**, from any one of:
  - a free [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) cluster (nothing to install; copy its connection string)
  - a local install of [MongoDB Community Server](https://www.mongodb.com/try/download/community)
  - Docker: `docker run -d --name studyforge-mongo -p 27017:27017 mongo:8`
- Optional: an [Anthropic API key](https://console.anthropic.com/) or OpenAI API key. Without one the app runs in demo mode.

### 1. Configure

```bash
cd studyforge
cp .env.example .env
```

Open `.env` and set the two secrets. Generate each one with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

```ini
JWT_SECRET=<first generated value>
INTERNAL_SERVICE_KEY=<second generated value>
MONGODB_URI=mongodb://localhost:27017        # or your Atlas connection string
ANTHROPIC_API_KEY=sk-ant-...                 # optional, see "AI providers"
```

### 2. Start the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python run_all.py
```

This starts the five services on ports 8001 to 8005 and keeps them running (Ctrl+C stops all of them). Collections and indexes are created automatically on first use; there are no migrations to run.

Check that they are up:

```bash
curl http://localhost:8001/health      # {"status":"ok","service":"auth"}
```

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**, create an account, upload a document and generate your first quiz. The frontend needs no configuration in development: the Vite dev server proxies `/api/*` to the services.

### 4. Optional: run the end-to-end test

With the backend running:

```bash
cd backend
source .venv/bin/activate
python smoke_test.py
```

It signs up a throwaway user and exercises every feature (auth, uploads of text, PPTX and PDF, generation, quizzes, flashcards, study plans, recommendations, gamification, analytics, access isolation). It works with any AI provider. With a real provider it makes seven small generation requests.

### Useful commands

| Command | Where | What it does |
|---|---|---|
| `python run_all.py` | `backend/` | Start all services with auto-reload |
| `python manage.py runserver 8003` | `backend/ai-service/` | Start a single service |
| `python smoke_test.py` | `backend/` | End-to-end API test |
| `npm run dev` | `frontend/` | Dev server with hot reload |
| `npm run build` | `frontend/` | Type-check and build to `frontend/dist` |
| `npm run lint` | `frontend/` | Lint |

## Configuration

Backend settings live in the root `.env` (see `.env.example` for the annotated list). All five services read the same file in development; in production each service gets the same variables from its environment.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `JWT_SECRET` | yes | – | Signs and verifies JWTs. Same value in every service. |
| `INTERNAL_SERVICE_KEY` | yes | – | Authenticates service-to-service event calls. Same value in every service. |
| `MONGODB_URI` | yes | `mongodb://localhost:27017` | MongoDB connection string |
| `MONGODB_DB_PREFIX` | no | `studyforge` | Databases are named `<prefix>_auth`, `<prefix>_documents`, ... |
| `DEBUG` | no | `false` | `true` only on your own machine |
| `AI_PROVIDER` | no | `auto` | `auto`, `anthropic`, `openai` or `mock` |
| `ANTHROPIC_API_KEY` | no | – | Claude API key |
| `ANTHROPIC_MODEL` | no | `claude-opus-5-5` | Claude model ID |
| `ANTHROPIC_EFFORT` | no | `medium` | `low` to `max`: thoroughness versus speed and cost |
| `ANTHROPIC_REFUSAL_FALLBACK` | no | `true` | Retry on Anthropic's fallback model if a safety filter declines a request |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | no | – / `gpt-5-mini` | OpenAI alternative |
| `AI_MAX_SOURCE_CHARS` | no | `300000` | Most document text sent per request (about 4 characters per token) |
| `CORS_ALLOWED_ORIGINS` | no | `http://localhost:5173` | Browser origins allowed to call the APIs |
| `MAX_UPLOAD_MB` | no | `20` | Largest accepted upload |
| `ACCESS_TOKEN_MINUTES` / `REFRESH_TOKEN_DAYS` | no | `30` / `14` | Token lifetimes |
| `AUTH_SERVICE_URL`, `DOCUMENT_SERVICE_URL`, `AI_SERVICE_URL`, `STUDY_SERVICE_URL`, `PROGRESS_SERVICE_URL` | no | `http://localhost:800x` | Where the services find each other |

Frontend settings (`frontend/.env.example`) are only needed in production, to point the app at separately deployed services: `VITE_AUTH_SERVICE_URL`, `VITE_DOCUMENT_SERVICE_URL`, `VITE_AI_SERVICE_URL`, `VITE_STUDY_SERVICE_URL`, `VITE_PROGRESS_SERVICE_URL`.

## AI providers and demo mode

All model calls go through one module, `backend/ai-service/tutor/llm.py`.

- **Claude (default).** Set `ANTHROPIC_API_KEY`. Requests use the official `anthropic` SDK with structured outputs (the response is constrained to a JSON schema), streaming, and prompt caching on the document text, so generating a quiz and then flashcards from the same documents re-reads them at a fraction of the price. The default model is `claude-opus-5-5`; set `ANTHROPIC_MODEL` to a cheaper model such as `claude-sonnet-5-5` or `claude-haiku-5-5` if cost matters more than quality.
- **OpenAI.** Set `OPENAI_API_KEY` (and `AI_PROVIDER=openai` if an Anthropic key is also set). Uses chat completions with a strict JSON schema. Set `OPENAI_MODEL` to a model your account can use.
- **Demo mode.** With no key, a rule-based generator produces fill-in-the-blank questions, extracted-sentence summaries and a templated plan. It exists so the whole product can be tried and tested offline; the output is clearly labelled "Demo" in the UI and is not a substitute for a real model.

Whatever the provider, every result is validated before it is stored: questions must have exactly four distinct options and a valid answer index, option order is shuffled, and unusable items are dropped.

Long documents: at most `AI_MAX_SOURCE_CHARS` characters are sent per request. If a selection is longer, each document is shortened proportionally and the UI tells the student what share of the text was used.

Cost: each generation sends the selected documents to the model. A 20-page set of notes is roughly 10,000 to 15,000 input tokens per request.

## How the gamification works

All rules are in one file: `backend/progress-service/progress/rules.py`.

**Streak.** A day counts once it contains a meaningful study activity: a completed quiz or test, a completed study-plan task, or at least five flashcards reviewed. Uploading files or generating content earns XP but does not keep a streak alive. Days follow the student's own time zone (sent by the browser), so a late-night session counts for the right day. Missing a day resets the current streak; the longest streak is kept.

**XP**

| Action | XP |
|---|---|
| Finish a quiz | 10 + 5 per correct answer |
| Finish a timed test | the same, times 1.25 |
| Score 90% or more (5+ questions) | +25 |
| Review a flashcard | 1 (again), 2 (hard), 3 (good or easy) |
| Complete a study-plan task | 15 (once per task) |
| Upload a document / create a plan | 10 |
| Generate a summary / explanation / quiz / deck | 8 / 5 / 5 / 5 |
| Meet every daily goal | +40, once a day |
| Unlock a badge | 25 (bronze), 50 (silver), 100 (gold) |

**Levels.** Going from level *n* to *n+1* costs `100 + 50 × (n − 1)` XP, so early levels come quickly and later ones take sustained work. Titles: Novice, Apprentice (3), Scholar (6), Adept (10), Expert (15), Master (20), Sage (30).

**Daily goals.** Questions answered, flashcards reviewed and minutes studied, each adjustable in Profile (0 switches a goal off).

**Badges.** Twenty achievements across quizzes, questions, perfect and high scores, streaks, flashcards, documents, plan tasks, goals, study time and levels.

**Flashcards** use an SM-2 style schedule (`backend/study-service/study/srs.py`): each rating moves a card's next due date, from ten minutes ("again") to progressively longer intervals.

## API reference

Every endpoint except sign-up, sign-in, refresh, logout and `/health` requires `Authorization: Bearer <access token>`. Errors have one shape: `{"detail": "message", "errors": {"field": ["..."]}}`. Actions that earn XP include a `rewards` object in their response.

**auth-service** `/api/auth`

| Method | Path | Purpose |
|---|---|---|
| POST | `/signup` | Create an account. Returns `{user, access, refresh}` |
| POST | `/signin` | Sign in |
| POST | `/refresh` | Exchange a refresh token for a new pair (the old one is revoked) |
| POST | `/logout` | Revoke a refresh token |
| GET, PATCH | `/me` | Read or update the profile |
| POST | `/change-password` | Change password and sign out other sessions |

**document-service** `/api/documents`

| Method | Path | Purpose |
|---|---|---|
| GET | `` | List documents (`?kind=`, `?subject=`, `?q=`) |
| POST | `` | Upload a file (multipart `file`, optional `title`, `subject`, `kind`) or paste notes (JSON `title`, `text`) |
| GET, PATCH, DELETE | `/{id}` | Read (with text preview), edit or delete |
| GET | `/{id}/text` | Full extracted text |
| GET | `/{id}/download` | Original file |
| POST | `/texts` | Text of several documents at once (used by ai-service) |

**ai-service** `/api/ai`

| Method | Path | Purpose |
|---|---|---|
| GET | `/status` | Active provider and model |
| GET, POST | `/summaries` | List or generate (`document_ids`, `length`, `focus`) |
| GET, DELETE | `/summaries/{id}` | |
| GET, POST | `/explanations` | List or generate (`topic`, `level`, optional `document_ids`) |
| GET, DELETE | `/explanations/{id}` | |
| GET, POST | `/study-plans` | List or generate (`goal`, `days`, `minutes_per_day`, `start_date`, `exam_date`, `focus`, `document_ids`) |
| GET, DELETE | `/study-plans/{id}` | |
| PATCH | `/study-plans/{id}/tasks/{taskId}` | Tick or untick a task (`done`) |
| GET | `/recommendations` | Latest recommendations |
| POST | `/recommendations/refresh` | Generate new ones from current progress |
| PATCH | `/recommendations/items/{itemId}` | Set `status` to `open`, `done` or `dismissed` |
| POST | `/generate/mcqs`, `/generate/flashcards` | Raw generation, used by study-service |

**study-service** `/api/study`

| Method | Path | Purpose |
|---|---|---|
| GET | `/overview` | Counts for the dashboard (cards due, ...) |
| GET | `/quizzes` | List quizzes |
| POST | `/quizzes/generate` | Generate (`document_ids`, `count`, `difficulty`, `mode`, `topic`, `time_limit_minutes`) |
| GET, DELETE | `/quizzes/{id}` | Quiz without the answer key |
| POST | `/quizzes/{id}/check` | Check one answer (practice mode only) |
| POST | `/quizzes/{id}/attempts` | Submit answers; graded on the server |
| GET | `/attempts`, `/attempts/{id}` | History and full review |
| GET | `/decks` | List decks |
| POST | `/decks/generate` | Generate (`document_ids`, `count`, `topic`) |
| GET, DELETE | `/decks/{id}` | Deck with cards |
| POST | `/decks/{id}/reviews` | Rate a card (`card_id`, `rating`, `duration_seconds`) |

**progress-service** `/api/progress`

| Method | Path | Purpose |
|---|---|---|
| GET | `/dashboard` | Level, streak, today's goals, accuracy, recent scores, subjects, activity |
| GET | `/analytics?days=7\|30\|90` | Time series, topic and difficulty breakdowns, heatmap |
| GET | `/achievements` | All badges with progress |
| GET, PUT | `/goals` | Daily goals |
| GET, PUT | `/settings` | Time zone |
| GET | `/activity` | Activity feed |
| GET | `/snapshot` | Compact performance summary (used by ai-service) |
| POST | `/events` | Internal only (`X-Service-Key`): report a study event |

## Run with Docker Compose

Runs MongoDB, the five services and an nginx gateway that also serves the built frontend.

```bash
cp .env.example .env        # set JWT_SECRET and INTERNAL_SERVICE_KEY (and an AI key if you have one)
docker compose up --build
```

Open **http://localhost:8080**. Only the gateway is published; the services reach each other by name on the internal network, and Compose overrides the service URLs and `MONGODB_URI` from `.env` accordingly.

## Deploy to Vercel

Vercel runs each Django service as a serverless function and the frontend as a static site. That means **six Vercel projects from one repository**: five backend services and the frontend. Vercel detects each Django project from its `manage.py` and `WSGI_APPLICATION` setting, so the services need no `vercel.json`.

You also need a hosted MongoDB, because Vercel has no database of its own: create a free **MongoDB Atlas** cluster, add a database user, and under *Network Access* allow `0.0.0.0/0` (Vercel functions have no fixed IP addresses). Copy the `mongodb+srv://...` connection string.

### Step 1: Push the repository

Push this folder to a GitHub, GitLab or Bitbucket repository. `.env` is ignored by git; never commit it.

### Step 2: Generate production secrets

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"   # JWT_SECRET
python -c "import secrets; print(secrets.token_urlsafe(48))"   # INTERNAL_SERVICE_KEY
```

### Step 3: Create the five backend projects

For each row, in the Vercel dashboard choose **Add New → Project**, import the repository, and set **Root Directory** to the folder shown. Leave the framework preset (Django) and build settings as detected.

| Project name (suggested) | Root Directory |
|---|---|
| `studyforge-auth` | `backend/auth-service` |
| `studyforge-documents` | `backend/document-service` |
| `studyforge-ai` | `backend/ai-service` |
| `studyforge-study` | `backend/study-service` |
| `studyforge-progress` | `backend/progress-service` |

**Before the first deploy**, add these environment variables to every backend project (Project → Settings → Environment Variables). The build imports the Django settings, so it fails if the two secrets are missing.

| Variable | Value |
|---|---|
| `JWT_SECRET` | the value from step 2 (identical in all five) |
| `INTERNAL_SERVICE_KEY` | the value from step 2 (identical in all five) |
| `MONGODB_URI` | your Atlas connection string |
| `DEBUG` | `false` |

Additionally, on `studyforge-ai`: `ANTHROPIC_API_KEY` (or `OPENAI_API_KEY` and `AI_PROVIDER=openai`). On `studyforge-documents`: `MAX_UPLOAD_MB=4` (see limits below).

Deploy each project and note its production URL, for example `https://studyforge-auth.vercel.app`.

Prefer the command line? With Vercel CLI 50.38 or newer, run `vercel deploy --prod` inside each service folder and add variables with `vercel env add`.

### Step 4: Tell the services where the others are

Now that all five URLs exist, add these to **every** backend project (no trailing slash), then redeploy each one so the values take effect:

| Variable | Value |
|---|---|
| `AUTH_SERVICE_URL` | `https://studyforge-auth.vercel.app` |
| `DOCUMENT_SERVICE_URL` | `https://studyforge-documents.vercel.app` |
| `AI_SERVICE_URL` | `https://studyforge-ai.vercel.app` |
| `STUDY_SERVICE_URL` | `https://studyforge-study.vercel.app` |
| `PROGRESS_SERVICE_URL` | `https://studyforge-progress.vercel.app` |

Verify each service: `https://studyforge-auth.vercel.app/health` should return `{"status":"ok","service":"auth"}`.

### Step 5: Deploy the frontend

Create a sixth project with **Root Directory** `frontend`. Vercel detects Vite (build command `npm run build`, output `dist`). `frontend/vercel.json` already contains the rewrite that makes client-side routes such as `/dashboard` work on refresh.

Add the service URLs as environment variables (they are read at build time):

| Variable | Value |
|---|---|
| `VITE_AUTH_SERVICE_URL` | `https://studyforge-auth.vercel.app` |
| `VITE_DOCUMENT_SERVICE_URL` | `https://studyforge-documents.vercel.app` |
| `VITE_AI_SERVICE_URL` | `https://studyforge-ai.vercel.app` |
| `VITE_STUDY_SERVICE_URL` | `https://studyforge-study.vercel.app` |
| `VITE_PROGRESS_SERVICE_URL` | `https://studyforge-progress.vercel.app` |

Deploy and note the frontend URL, for example `https://studyforge.vercel.app`.

### Step 6: Allow the frontend's origin (CORS)

The browser now calls five other origins, so each backend project must allow the frontend. Add to **every** backend project and redeploy:

| Variable | Value |
|---|---|
| `CORS_ALLOWED_ORIGINS` | `https://studyforge.vercel.app` (comma-separate additional domains) |

Open the frontend URL, sign up and upload a document.

### Limits to know about on Vercel

- **Uploads are capped at 4.5 MB** per request on Vercel Functions, which is why step 3 sets `MAX_UPLOAD_MB=4`. Larger files are rejected with a 413 before they reach Django. (Vercel offers a 20 MB limit in beta on Pro plans; see their Functions limits page.) Pasted notes and most slide decks fit comfortably; large scanned PDFs do not.
- **Functions time out after 300 seconds** by default, which is ample for generation, but a quiz request passes through three functions (study → ai → documents), so very large documents are slower than on a normal server.
- **Preview deployments** are protected by Vercel Authentication by default, so services cannot call each other's preview URLs. Use the production URLs in the variables above.
- **Cold starts** make the first request after idle time slower.
- A custom domain changes the frontend's origin: add it to `CORS_ALLOWED_ORIGINS`.

If the limits matter for you, the same code runs unchanged on any container host (Render, Railway, Fly.io, a VPS) using `backend/Dockerfile`, with the frontend still on Vercel.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `ImproperlyConfigured: JWT_SECRET and INTERNAL_SERVICE_KEY must be set` | `.env` is missing or the two values are empty. Copy `.env.example` to `.env` at the repository root and fill them in. |
| "The database is unavailable" (503) | MongoDB is not reachable at `MONGODB_URI`. Start it, or check the Atlas user, password and network access list. |
| "Cannot reach the server" in the browser | The backend services are not running. Start `python backend/run_all.py`. |
| Everything works but XP never changes | A service cannot reach `progress-service`, or `INTERNAL_SERVICE_KEY` differs between services. Check the service's log for "Could not record ... event". |
| "Demo mode" banner | No AI key is configured. Add `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` to `.env` and restart the backend. |
| "The Anthropic API key was rejected" | The key is wrong or revoked. |
| A document shows "No text found" | It is a scanned or image-only file. Run OCR on it first; the AI features need selectable text. |
| A `.ppt` shows "Unreadable" | Legacy PowerPoint support is best effort. Save it as `.pptx` and upload again. |
| CORS errors in production | `CORS_ALLOWED_ORIGINS` on the backend does not include the frontend's exact origin (scheme and host, no trailing slash). |
| Port already in use | Another process holds 8001 to 8005 or 5173. Stop it, or run a service on another port and update the matching `*_SERVICE_URL`. |

## Security notes

- Passwords are hashed with Django's PBKDF2 hasher. Sign-in and sign-up are rate limited per IP address (`AUTH_RATE_LIMIT`, default 30 per minute).
- Access tokens last 30 minutes; refresh tokens are single-use and revocable. Changing your password signs out every other session.
- Every query is scoped to the authenticated user, so one student can never read another's documents, quizzes or progress.
- The browser keeps tokens in `localStorage`, which is simple and works across separately hosted services, but is readable by any script on the page. If you add third-party scripts, consider moving the refresh token to an `HttpOnly` cookie behind a single gateway domain.
- Set `DEBUG=false`, real secrets and an explicit `ALLOWED_HOSTS` in production.
- Uploaded text is sent to the AI provider you configure. Tell your users.
# studyforge

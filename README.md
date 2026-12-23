# PRAXIS

**PRAXIS** is a curriculum-aware, interactive computer science learning platform designed initially for **UPES B.Tech CSE** and architected to expand cleanly to additional universities and programmes.

> **Project Status: Milestone 2C.1 — Curriculum Schema v2, YAML Packs & Validation Pipeline (implemented, uncommitted awaiting review)**
> Builds on committed Milestone 2B (`16b892c`). Adds subtopics (`parent_topic_id`), `topic_archetype`, `subject_kind`, `subject_prerequisites`, `curriculum_review_events`, widened `praxis_live`/`assess` pillars & question types, declarative YAML curriculum packs, a clearly labelled synthetic 8-semester demo pack (`curriculum/packs/demo-v1/`), validation/import/report CLIs, and `ADR-0010` (SSE streaming for PRAXIS LIVE). Zero official UPES syllabus content loaded; `curriculum/source/` remains unread and gitignored.

---

## The Problem

Most computer science students oscillate between two broken tools:

- **Conventional LMS platforms** host static PDFs, slides, and disconnected quizzes with little conceptual feedback or debugging practice.
- **Generic AI chatbots** answer questions quickly without grounding in a university's actual syllabus, learning outcomes, prerequisite structure, or verifiable runtime behavior — often encouraging passive copying over understanding.

PRAXIS bridges that gap by grounding interactive explanations, simulations, code execution tracing, assessments, and AI guidance directly in verified, versioned university curricula.

---

## Primary Users

- **Students** — learning core CS subjects, building mental models through simulations, tracing and debugging code, practicing DSA/interview problems, and tracking true concept mastery over time.
- **Faculty & Teaching Assistants** — inspecting cohort mastery and misconception patterns, authoring aligned assessments and rubrics, reviewing submissions, and verifying curriculum accuracy.
- **Curriculum Authors & Institution Admins** *(later phase)* — managing versioned programmes, academic calendars, access roles, and multi-university onboarding.

---

## Core Planned Learning Experience

1. **Curriculum-aligned learning workspace** linking programme outcomes, prerequisites, lessons, and worked examples.
2. **Interactive 2D & selective 3D visualizations** (`D3`/`SVG` and `Three.js`) to build durable mental models.
3. **PRAXIS LIVE** — an isolated, step-by-step code execution and state-tracing environment (starting with **Python**, extensible to **C** and **C++**).
4. **Practice & server-verified assessments** with public/hidden test suites and prediction-before-execution prompts.
5. **Grounded AI tutoring** providing Socratic hints and misconception feedback anchored in verified curriculum and execution traces.
6. **Mastery & retention tracking** focused on transfer, prediction accuracy, delayed recall, and debugging skill rather than raw time-on-page.

---

## Major Planned Modules

- Identity, AuthN/AuthZ & multi-tenant institutional scoping
- Curriculum Engine (versioned, provenance-tracked graph)
- Learning Engine (lesson progression & concept prerequisites)
- Interactive Simulation Engine (browser-side deterministic models)
- PRAXIS LIVE Execution Worker (isolated untrusted-code runner & tracer)
- Assessment Engine (quizzes, coding assignments, deterministic grading)
- Mastery & Analytics Engine (evidence-based retention & misconception tracking)
- AI Orchestrator (grounded hints, guardrails, cost/rate budgets)
- Student Experience & Faculty Experience (`Next.js`)

---

## Planned Technology Stack

| Layer | Planned Choice |
|---|---|
| Frontend | Next.js (React, TypeScript) |
| Backend | Python / FastAPI (modular monolith) |
| Database | PostgreSQL (SQLAlchemy 2.x + Alembic) |
| Package Management | npm & npm workspaces (initial choice) |
| Visualizations | D3 / SVG (2D), Three.js (selective 3D) |
| Execution Engine | Isolated Linux worker (Python first; C/C++ later) |
| Local Environment | Docker Desktop with WSL2 backend |
| Cache / Queue (Deferred) | Redis only when justified by workload |

See [TECH_STACK.md](docs/architecture/TECH_STACK.md) for verified runtime versions and rationale.

---

## Repository Organization (Current)

```text
PRAXIS/
├── apps/
│   ├── api/                  # Python 3.14 + FastAPI modular monolith, SQLAlchemy 2.x, Alembic
│   └── web/                  # Next.js 16 (App Router, TypeScript strict) editorial shell & E2E
├── packages/
│   └── contracts/            # OpenAPI 3.1 JSON + generated TypeScript types
├── infra/
│   └── docker/               # Local PostgreSQL 18 Docker Compose (loopback-only, no Redis)
├── .github/workflows/ci.yml  # Baseline CI (lint, typecheck, contracts, tests, build, E2E)
├── docs/                     # Product, architecture, design, ADRs, phase tracker
├── curriculum/source/        # Local, gitignored, protected source material
├── .nvmrc / .python-version  # Pinned runtime targets (26.15.1 / 3.14.10)
├── .npmrc / package.json     # npm workspaces with engine-strict=true
├── .env.example              # Environment template (no secrets)
├── AGENTS.md                 # Persistent engineering agreement
└── README.md                 # Project overview
```

## Local Development Commands (Milestone 2B)

Ensure Node.js **`26.15.1`** (`.nvmrc`; `engine-strict=true` blocks older versions on `npm install`), `uv` with Python **`3.14.10`** (`.python-version`), and Docker Desktop (WSL2) are active.

```powershell
# 1. Start PostgreSQL 18 (after copying infra/docker/.env.example -> infra/docker/.env)
npm run db:up
npm run db:status

# 2. Apply migrations and load the synthetic demo curriculum pack (after copying apps/api/.env.example -> apps/api/.env)
uv --directory apps/api run alembic upgrade head
npm run curriculum:validate
npm run curriculum:import:demo
npm run curriculum:report
npm run db:seed:demo

# 3. Backend API
npm run dev:api

# 4. Frontend app (new terminal; proxies /api/v1/* same-origin)
#    Demo: http://127.0.0.1:3000/learn/topics/binary-search | Auth: /login, /register, /progress, /account
npm run dev:web

# 5. Auth maintenance (optional manual/cron purge of expired sessions & stale rate buckets)
npm run auth:cleanup

# 6. Shared OpenAPI contracts
npm run contracts:generate   # regenerate openapi.json & schema.d.ts after API schema edits
npm run contracts:check      # verify zero drift (run in CI)

# 7. Quality checks
npm run test:sim
npm run format:check
npm run lint:web
npm run typecheck:web
npm run build:web
npm run test:e2e
```

*Windows Python 3.14 + `psycopg` v3 async:* `npm run dev:api` invokes `uvicorn --reload --loop praxis_api.core.runtime:create_event_loop`, returning `asyncio.SelectorEventLoop` on Windows (and standard `asyncio.new_event_loop()` on POSIX) without using the deprecated `asyncio.set_event_loop_policy` API. Alembic migrations run synchronously via `psycopg` v3 for cross-platform parity.

---

## Protected Source Material Notice

Local source handbooks placed in `curriculum/source/` are **excluded from Git via `.gitignore`** and must **not** be committed, uploaded, reproduced verbatim, or published without explicit permission from the copyright holder.

---

## Key Documentation

- [Engineering Agreement](AGENTS.md)
- [Product Vision](docs/product/VISION.md)
- [Requirements](docs/product/REQUIREMENTS.md)
- [Roadmap](docs/product/ROADMAP.md)
- [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Technology Stack & Versions](docs/architecture/TECH_STACK.md)
- [Architecture Decision Records](docs/architecture/decisions/)
- [Design Requirements](docs/design/DESIGN_REQUIREMENTS.md)
- [Phase Tracker](docs/project/PHASE_TRACKER.md)

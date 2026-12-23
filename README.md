# PRAXIS

**PRAXIS** is a curriculum-aware, interactive computer science learning platform designed initially for **UPES B.Tech CSE** and architected to expand cleanly to additional universities and programmes.

> **Project Status: Foundation Phase (Milestone 1B — Governance & Documentation)**
> No application code, database schema, execution sandbox, AI integration, or curriculum ingestion has been implemented yet. All product capabilities described below are **planned**.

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
├── AGENTS.md                 # Persistent engineering agreement for agents & contributors
├── README.md                 # Project overview
├── .gitignore                # Excludes secrets, artifacts, and curriculum/source/
├── .gitattributes            # Cross-platform line-ending rules (LF/CRLF/binary)
├── .editorconfig             # Shared editor formatting defaults
├── docs/
│   ├── product/
│   │   ├── VISION.md
│   │   ├── REQUIREMENTS.md
│   │   └── ROADMAP.md
│   ├── architecture/
│   │   ├── SYSTEM_ARCHITECTURE.md
│   │   ├── TECH_STACK.md
│   │   └── decisions/        # Approved Architecture Decision Records (ADRs)
│   ├── design/
│   │   └── DESIGN_REQUIREMENTS.md
│   └── project/
│       └── PHASE_TRACKER.md
└── curriculum/
    └── source/               # Local, gitignored, protected source material
```

*Application directories (`apps/`, `packages/`, `infra/`) will be created in Milestone 1C after Milestone 1B review and Docker setup.*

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

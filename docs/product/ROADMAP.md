# PRAXIS — Milestone Roadmap

> **Status:** Foundation Phase.
> This roadmap orders milestones by **dependency and risk**, not arbitrary calendar deadlines. Scope at later stages remains subject to pilot evidence and owner approval.

---

## MVP Milestone Definitions

- **Technical MVP — First Demonstrable Vertical Slice** *(target after Phases 1C–5A)*: Proves the end-to-end learning loop on one verified course slice — a student can (1) open a course, (2) select a topic, (3) study verified learning content, (4) interact with a relevant visualization, (5) predict Python execution behavior, (6) run Python code through isolated PRAXIS LIVE, (7) inspect a bounded execution trace, (8) complete a short assessment, and (9) have learning evidence recorded.
- **Pilot-Ready MVP** *(target after Phase 9A)*: Adds the security hardening (including production sandbox evaluation), privacy/legal compliance, IP clearance, institutional authorization, reliability, backup/recovery, and operational readiness required for an approved student pilot.

*Neither MVP milestone is implemented yet.*

---

## Dependency Overview

```text
1A Survey (done)
   └── 1B Governance & Docs (current)
          └── 1C Environment Parity & Skeleton
                 ├── 2A Curriculum Schema & Sample Slice
                 │      └── 3A Core Learning Workspace & 2D Sim
                 ├── 2B AuthN/AuthZ & Tenant Baseline
                 │      └── 3A Core Learning Workspace & 2D Sim
                 └── 4A PRAXIS LIVE Python Sandbox (Security-First)
                        └── 4B Trace Protocol & Live UI Integration
                               └── 5A Practice, Assessments & Mastery Evidence
                                      ├── 6A Grounded AI Orchestrator
                                      ├── 7A Faculty Tools & Analytics
                                      └── 8A C/C++ Runner Extension
                                             └── 9A Controlled Pilot & Hardening
                                                    └── 10A Multi-University Expansion
```

---

## Phases & Milestones

### Phase 1 — Foundation & Environment
- **1A — Discovery and Assessment:** Read-only survey of workspace, environment, handbook presence, risks, and decisions.
- **1B — Repository Governance & Documentation** *(current)*: Remove nested empty `.git`, add `.gitignore`/`.gitattributes`/`.editorconfig`, author `AGENTS.md`, `README.md`, product/architecture/design docs, ADRs, and Docker prerequisite guidance.
- **1C — Environment Parity & Platform Skeleton:**
  - *Depends on:* 1B review + Docker Desktop (WSL2) installed + confirmed runtime versions.
  - *Delivers:* npm workspace root, empty-but-runnable `Next.js` frontend shell, `Python/FastAPI` modular monolith skeleton, PostgreSQL via Docker Compose, Alembic baseline, shared contract pipeline, lint/typecheck/test tooling, and CI workflow.

### Phase 2 — Core Foundations (Curriculum & Identity)
- **2A — Curriculum Data Model & Verified Sample Slice:**
  - *Depends on:* 1C.
  - *Delivers:* Versioned multi-university curriculum schema (`institutions → programmes → curriculum_versions → courses → units → topics → learning_outcomes`), acyclic prerequisite validation, provenance fields, immutable publishing, and **one verified sample course** (pending IP clearance / authored original content).
- **2B — Identity, AuthN/AuthZ & Multi-Tenant Scoping:**
  - *Depends on:* 1C.
  - *Delivers:* Secure auth/session flows, RBAC (`student`, `faculty`, `admin`), institution/cohort scoping, and automated negative authorization tests.

### Phase 3 — Core Learning Experience
- **3A — Design System, Student Shell & Learning Workspace:**
  - *Depends on:* 2A, 2B.
  - *Delivers:* Core dark-first editorial design tokens and accessible UI primitives (selectively applying the nine interaction patterns), responsive landing page, student dashboard shell, course roadmap, and calm learning workspace.
- **3B — Interactive Visualization Engine (2D First):**
  - *Depends on:* 3A.
  - *Delivers:* Deterministic browser-side simulation core + initial `D3`/`SVG` interactive visualizations with step/scrub/keyboard/reduced-motion support. (Selective `Three.js` deferred until a topic clearly benefits.)

### Phase 4 — PRAXIS LIVE (Python First)
- **4A — Isolated Python Execution Worker & Adversarial Security Suite:**
  - *Depends on:* 1C (Linux Docker runtime).
  - *Delivers:* Separate `worker-exec` service, hardened Python sandbox image (non-root, `--network=none`, RO rootfs, caps dropped, seccomp, CPU/mem/PID/time/output limits), and mandatory adversarial tests (fork bomb, OOM, infinite loop, FS/network escape, stdout bomb).
- **4B — Bounded Execution Trace & Live UI:**
  - *Depends on:* 3A, 4A.
  - *Delivers:* Versioned bounded trace schema with explicit truncation states, golden-trace tests, streaming/polled status UX, and developer-grade PRAXIS LIVE workspace (including mobile tabbed layout).

### Phase 5 — Practice, Assessments & Mastery
- **5A — Assessments & Append-Only Mastery Evidence:**
  - *Depends on:* 2A, 2B, 4B.
  - *Delivers:* Prediction-before-execution prompts, formative checks, debugging exercises, server-side coding evaluation with hidden test cases, immutable evidence log, and initial topic/outcome mastery projections.
- **5B — Delayed Retention & Transfer Loops:**
  - *Depends on:* 5A.
  - *Delivers:* Spaced review resurfacing and transfer-variant exercises aligned to curriculum outcomes.

### Phase 6 — Grounded AI Orchestrator
- **6A — Safe, Syllabus-Grounded AI Tutoring:**
  - *Depends on:* 2A, 4B, 5A.
  - *Delivers:* Provider-agnostic AI adapter, RAG/context grounding restricted to published curriculum & sanitized traces, Socratic hint guardrails, cost/rate budgets, PII redaction, prompt-injection tests, and automated eval harness.

### Phase 7 — Faculty Tools & Analytics
- **7A — Faculty Dashboard & Assessment Authoring:**
  - *Depends on:* 2B, 5A.
  - *Delivers:* Section-scoped mastery views, misconception hotspot summaries, assignment/rubric/hidden-test management, submission inspection, and audited manual overrides.

### Phase 8 — Language & Visualization Expansion
- **8A — PRAXIS LIVE C & C++ Support:**
  - *Depends on:* 4A, 4B (proven Python runner stability).
  - *Delivers:* Additional isolated compile/run/trace worker images for C and C++ with language-specific security and memory/UB bounds testing.
- **8B — Selective 3D Visualizations & DSA/Interview Tracks:**
  - *Depends on:* 3B, 5A.
  - *Delivers:* Targeted `Three.js` visualizations (with accessible 2D/text fallbacks) and curriculum-linked DSA/interview practice paths.

### Phase 9 — Controlled Pilot & Production Hardening
- **9A — Security, Privacy & Load Readiness:**
  - *Depends on:* 3A–5A minimum (plus 6A/7A as agreed for pilot scope).
  - *Delivers:* Upgraded sandbox isolation (gVisor/Firecracker/Kata on Linux hosts), privacy/legal compliance review (including IP verification), classroom burst-load testing, observability/backups/recovery drills, and independent security review.
- **9B — UPES B.Tech CSE Controlled Pilot:**
  - *Depends on:* 9A + institutional approval.
  - *Delivers:* Small cohort pilot measuring learning transfer, prediction accuracy, delayed retention, and debugging gains — plus usability feedback from students and faculty.

### Phase 10 — Multi-University Expansion
- **10A — Second University Validation & Scale:**
  - *Depends on:* 9B outcomes.
  - *Delivers:* Onboard a second institution's programme schema/version without core code forks, evaluate Redis/horizontal scaling only where telemetry justifies it, and revisit SSO/LTI/self-hosted AI demands based on real partner requirements.

---

## Scope & Validation Caveats

- Pilot scope may intentionally ship **before** 6A (AI) or 8A (C/C++) if the core curriculum + visualization + Python PRAXIS LIVE loop delivers strong standalone value.
- All faculty reporting, SSO/LTI, accreditation mapping, and legal compliance items require validation with actual institutional stakeholders.

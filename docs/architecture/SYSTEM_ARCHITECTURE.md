# KIKIZA — System Architecture

> **Status:** Active Implementation (Milestones 1B–2B completed & committed; Milestone 2C.1 in progress).
> Note: Following the Milestone 2A product-direction reset (`ADR-0008`, `ADR-0009`), initial schema/UI targets B.Tech CSE directly (`Semesters 1–8 → Subjects → Units → Topics/Subtopics`) without premature multi-university hierarchy tables. KIKIZA LIVE uses **SSE** (`ADR-0010`) rather than HTTP polling.

---

## 1. Architectural Style

KIKIZA uses a **modular monolith** for the core web platform, paired with a **separately isolated execution worker** for untrusted code execution (**KIKIZA LIVE**).

This keeps operational complexity low during early milestones while enforcing the one **hard security boundary** that cannot safely live inside the main API process. Additional services are extracted only when demonstrated workload, isolation, or ownership needs justify the operational cost.

---

## 2. High-Level Component Diagram

```text
                         ┌──────────────────────────────┐
                         │      Next.js Frontend        │
                         │  (Student, Faculty, Landing) │
                         │   D3/SVG (2D) · Three.js*    │
                         └──────────────┬───────────────┘
                                        │ HTTPS / JSON (OpenAPI contract)
                                        │ + SSE (KIKIZA LIVE updates, ADR-0010)
                                        ▼
                         ┌──────────────────────────────┐
                         │  Python / FastAPI Backend    │
                         │      (Modular Monolith)      │
                         │                              │
                         │  auth · curriculum · learning│
                         │  assessments · mastery       │
                         │  execution · ai* · faculty*  │
                         └──────┬──────────────┬────────┘
                                │              │
               SQLAlchemy 2.x   │              │  Narrow internal pull/report
               + Alembic        │              │  channel (service-auth token)
                                ▼              │  over Postgres-backed queue*
                  ┌──────────────────────┐     ▼
                  │     PostgreSQL       │  ┌──────────────────────────┐
                  │  Primary Relational  │  │  KIKIZA LIVE Worker      │
                  │   & Evidence Store   │  │  (Separate Trust Zone)   │
                  └──────────────────────┘  │                          │
                                            │  Coordinator → ephemeral │
      * deferred / selective                │  untrusted sandbox:      │
                                            │  • Python (Phase 4 MVP)  │
                                            │  • C / C++ (Phase 8)     │
                                            │                          │
                                            │  No DB creds · No secrets│
                                            │  --network=none · RO FS  │
                                            │  seccomp · cgroup limits │
                                            └──────────────────────────┘
```

---

## 3. Core Component Responsibilities

### 3.1 Frontend (`Next.js`, TypeScript)
- Renders landing page, student dashboard, learning workspace, interactive visualizations (`D3`/`SVG` for 2D; selective `Three.js` for 3D), **KIKIZA LIVE** editor/tracer UI, faculty dashboard, and touch-first mobile layouts.
- Consumes typed client contracts generated from the FastAPI OpenAPI schema.
- Holds **no** database credentials, **no** provider secrets, and **no** authoritative grading or authorization logic.

### 3.2 Backend (`Python` / `FastAPI` Modular Monolith)
Organize internal domain modules behind explicit service interfaces so boundaries remain clean and testable:

- **Identity & AuthZ (`auth`):** Authentication, sessions, RBAC (`student`, `faculty`, `admin`, later `ta`/`author`), institution/cohort scoping (fail-closed cross-tenant enforcement), and audit hooks.
- **Curriculum Engine (`curriculum`):** Multi-university hierarchy (`institution → programme → curriculum_version → course → unit → topic → learning_outcome`), acyclic prerequisite graph validation, provenance tracking, immutable publishing.
- **Learning Engine (`learning`):** Lesson structure, reading progression, resume state, links between topics, simulation configs, and exercises.
- **Execution API (`execution`):** Validates requests, enforces per-user rate/concurrency limits, enqueues jobs, tracks state machine (`idle → queued → running → succeeded | failed | timed_out | truncated`), serves bounded trace payloads. **Never runs student code directly.**
- **Assessment Engine (`assessments`):** Formative checks, debugging exercises, server-side coding evaluation (expected outputs, assertions, and rubrics remain strictly inside this trusted module; worker outputs are validated as untrusted data; raw hidden-test outputs are never exposed directly to students), and immutable attempts.
- **Mastery & Analytics (`mastery`):** Append-only learning evidence store plus recomputable topic/outcome mastery, prediction accuracy, delayed retention, and debugging projections.
- **AI Orchestrator (`ai`, later phase):** Provider-agnostic LLM adapter, curriculum-grounded context assembly with structural separation between instructions and retrieved/user content, indirect prompt-injection defenses, PII redaction, token/cost/rate budgets, source verification, and untrusted output validation.
- **Faculty & Admin (`faculty`, later phase):** Section-scoped cohort views, misconception aggregates, assignment/rubric authoring, audited grade overrides.

### 3.3 Database (`PostgreSQL` + `SQLAlchemy 2.x` + `Alembic`)
- Source of truth for users, institutions, curriculum versions, lessons, attempts, execution job metadata, append-only mastery evidence, and audit logs.
- Use `JSONB` selectively for versioned simulation scenario configs and bounded metadata — keep core relationships normalized with foreign keys and constraints.
- Pin cohorts/enrollments to an immutable `curriculum_version_id`.
- **Multi-tenant relational baseline:** Scope institution-owned entities consistently with `institution_id`, reinforce ownership via foreign-key and relational integrity (composite tenant-aware constraints where practical), enforce tenant/authorization scoping in every query, and **fail closed** on cross-tenant access.
- Use Alembic for forward-only, version-controlled schema migrations.
- **PostgreSQL Row-Level Security (RLS)** is **not implemented yet**; it may be introduced later as defense-in-depth following dedicated implementation and performance review.

### 3.4 Shared API Contracts
- **FastAPI OpenAPI 3.1** schema is the single source of truth for HTTP request/response shapes.
- Generate TypeScript types from OpenAPI into the frontend workspace package so contract drift fails CI at type-check time.
- Define execution trace payloads as a **versioned schema** (e.g., `trace_schema_version`) so frontend trace visualizers and future C/C++ runners remain decoupled.

### 3.5 Separate Execution Worker (`KIKIZA LIVE`)
- Runs on a **dedicated Linux execution host/VM** separate from the API and PostgreSQL hosts, with **pluggable language runners** (Python first; C and C++ later).
- **Two-layer trust separation (coordinator vs. sandbox):**
  - **Worker coordinator (trusted infrastructure):** Polls queued execution jobs over a narrow, service-authenticated internal endpoint on FastAPI (which owns the PostgreSQL queue table via `SELECT ... FOR UPDATE SKIP LOCKED`), using idempotency keys, job leases, and strict timeouts. The coordinator holds **no direct PostgreSQL credentials**, **no external LLM keys**, and **no user-facing secrets**.
  - **Docker daemon boundary:** Access to the Docker daemon (or container runtime socket) is highly privileged — effectively root-equivalent on the execution host — and **must be treated as a host-security boundary**. It is **never** exposed to FastAPI or to untrusted sandbox containers.
  - **Untrusted sandbox container (ephemeral per job):** Receives only narrowly scoped per-job data (submitted source and single-run input) and bounded ephemeral temporary storage. It must **never** receive Docker socket mounts, host credentials, application secrets, or unrestricted host mounts.

| Aspect | Worker Coordinator (Trusted Infrastructure) | Sandbox Container (Untrusted Environment) |
|---|---|---|
| **Runtime privilege** | Isolated service managing sandbox lifecycle via runtime API | Non-root UID, all capabilities dropped, `no-new-privileges` |
| **Container runtime / socket** | Sole component permitted to invoke local runtime daemon (host-security boundary) | **Never** mounted or reachable |
| **Network** | Narrow internal egress solely to FastAPI internal job/result endpoint | `--network=none` |
| **Filesystem** | Restricted read-only assets + scoped per-job staging | Read-only rootfs + tiny size-capped ephemeral `tmpfs` `/tmp` |
| **Credentials / secrets** | Scoped worker service-auth token only (no DB creds, no LLM/signing keys) | **None** |
| **Resource limits** | Host/service watchdog + bounded concurrency pool | Strict cgroup CPU, memory (no swap), PID, wall-clock, and output/trace byte caps |

- **Ordinary container defaults are NOT sufficient for production:** Plain Docker (`runc`) isolation alone is acceptable only for controlled local development. Production execution of arbitrary student code requires hardened isolation — **gVisor (`runsc`), Firecracker microVMs, or Kata Containers** — selected via separate security evaluation before public/pilot exposure.
- **Failure modes & recovery (fail closed):**
  - **Coordinator crash / restart:** Unfinished job leases expire; jobs are marked failed or idempotently requeued up to a strict max-attempt cap. Stale staging data and orphaned sandbox containers are reaped on startup.
  - **Docker daemon unavailable / unresponsive:** Health checks mark the worker unavailable; queued jobs wait with explicit backpressure or time out with a clear infrastructure-failure state. **Never** fall back to running student code on FastAPI or the host OS.
  - **Sandbox crash / OOM / timeout / output overflow:** Force-kill the sandbox container, discard ephemeral state, and emit a structured, bounded status (`timed_out`, `memory_limit_exceeded`, `output_truncated`, `sandbox_error`, etc.) without leaking host paths, stack traces, or internals.
- **Untrusted worker output:** The FastAPI backend and `Assessment Engine` must validate every returned worker payload (job ID/idempotency match, schema, status enum, byte caps) and treat all worker output (`stdout`, `stderr`, `trace`) as **untrusted data**.

#### Python Execution Tracing Design Requirements (Implementation TBD)
The exact tracing mechanism (`sys.monitoring`, `sys.settrace`, `bdb`, AST instrumentation, or equivalent) is **intentionally not selected yet** and must be decided in a dedicated technical decision after verifying Python 3.14 compatibility and security characteristics. Any chosen tracer must satisfy:
- **Bounded, controlled inspection:** Serialize only explicitly supported primitive types and containers (`None`, `bool`, `int`, `float`, `str`, `bytes`, `list`, `tuple`, `dict`, `set`) under strict caps for nesting depth, element count, string length, total frames, step count, and serialized byte size.
- **No blind user-code execution during serialization:** Never blindly invoke arbitrary student-defined `__repr__()`, `__str__()`, `@property` getters, descriptors, or custom methods when capturing state. Represent unsupported/custom objects as safe opaque type descriptors (or strictly read-only safe inspection that cannot trigger side effects or hangs).
- **Edge-case handling:** Safely handle deep/infinite recursion, exceptions (type + bounded safe message + traceback location without calling arbitrary user methods), cyclic references (identity tracking), oversized structures (preview + truncated count), unsupported objects, and trace exhaustion.
- **Explicit semantics:** Document exact step semantics (pre/post line capture, call/return/exception events), variable-capture scope (locals/globals allowlist), and aliasing/mutation representation before implementation.
- **Explicit truncation & failure states:** Distinguish `succeeded`, `failed`, `timed_out`, `memory_limit_exceeded`, `output_truncated`, `trace_truncated`, `tracer_error`, and `sandbox_error`.
- **Tracer self-protection:** Protect the tracer itself against resource exhaustion (wall-clock watchdog, step counter checked *before* serialization, bounded buffer, fail-safe teardown).
- **Verification:** Maintain a deterministic **golden-trace test suite** covering primitives, aliasing, recursion, loops, exceptions, custom objects with hostile `__repr__`/`@property`, and truncation boundaries.

#### Hidden Assessment Data Boundary
- **Hidden test inputs** may necessarily be passed into the sandbox one run at a time so student code can execute against them.
- **Expected outputs, assertions, and grading rubrics** must remain exclusively inside the trusted `Assessment Engine` and **never** enter the sandbox container.
- **Raw hidden-test outputs** must not be exposed directly to students; return only controlled assessment feedback (e.g., pass/fail status, test category, sanitized failure hint).

### 3.6 Visualizations (`D3`/`SVG` & Selective `Three.js`)
- Pure, deterministic simulation state engines run client-side, decoupled from React/rendering so step transitions can be unit-tested independently. Scenario configuration metadata is served by `curriculum`/`learning` rather than a separate backend simulation service.
- Default to crisp, lightweight, accessible **D3/SVG** for 2D diagrams, data structures, timelines, and algorithms.
- Use **Three.js** selectively only where 3D spatial intuition genuinely helps — always with graceful fallback for low-power devices and reduced motion.

### 3.7 Deferred Infrastructure (`Redis` & Object Storage)
- **Redis:** Do **not** deploy initially. Start with PostgreSQL-backed job queues (`SELECT ... FOR UPDATE SKIP LOCKED`) and DB/in-memory coordination to keep local and early deployment simple. Introduce Redis only when justified by burst-queue throughput, live multi-instance pub/sub, or distributed rate limiting.
- **S3-compatible object storage:** Add later if large trace archives, media assets, or exported reports outgrow PostgreSQL comfortably.

---

## 4. Key Data Flows

1. **Learning Read Path:** `Next.js` → `FastAPI (auth + curriculum + learning)` → `PostgreSQL` (pinned `curriculum_version_id`) → typed response → browser-side simulation runs locally.
2. **KIKIZA LIVE Run Path:** `Next.js` → `FastAPI (execution API: auth, validate, rate-limit, enqueue)` → job row → worker coordinator pulls via internal authenticated endpoint → ephemeral isolated Python sandbox → bounded trace & output returned → FastAPI validates worker payload as untrusted & persists → `Next.js` renders state transition and trace.
3. **Graded Submission Path:** Coordinator feeds single-run test input into sandbox (no expected outputs/rubrics) → worker returns bounded output → trusted `Assessment Engine` validates worker payload and checks output against hidden expected values/rubrics → controlled feedback returned (no raw hidden-test outputs) → immutable attempt + evidence event written → `Mastery Engine` updates projections.
4. **AI Tutoring Path (later):** `Next.js` → `FastAPI (ai-orchestrator)` → gathers verified curriculum slice + sanitized trace + learner context (PII minimized) → separates instructions from untrusted retrieved/student content → calls provider adapter → validates output as untrusted, checks source grounding (refuses missing facts), and returns Socratic hint.

---

## 5. Security Boundaries

| Boundary | Threat Mitigated | Primary Controls |
|---|---|---|
| Browser ↔ API | Tampering, CSRF, XSS, unauthorized access | HTTPS, strict validation, CSP/security headers, server-side AuthN/AuthZ |
| API ↔ Database | Cross-tenant leakage, SQL injection | Parameterized SQLAlchemy queries, mandatory tenant/role filters, FK/relational ownership, fail-closed access, negative auth tests (RLS as future defense-in-depth) |
| API ↔ Execution Worker | RCE, spoofed results, DoS | Service-authenticated narrow internal channel, zero DB creds in worker, no Docker socket on API, worker results validated as untrusted data |
| Worker Coordinator ↔ Docker Daemon | Host compromise (root-equivalent socket) | Dedicated execution host/VM separate from API/DB, no ambient cloud/DB credentials, least-privilege egress; **never** expose daemon to FastAPI or sandboxes |
| Worker Coordinator ↔ Sandbox | Container escape, secret theft, DoS | No socket/host/secret mounts, `--network=none`, RO rootfs, bounded `tmpfs`, dropped caps, seccomp, cgroups, wall-clock/output/trace caps; hardened runtime (gVisor/Firecracker/Kata) required for production |
| Worker Host (Compromise Scenario) | Lateral movement, credential harvesting | Assume sandbox escape could compromise execution host: isolate host/VM on separate network segment from API/DB, hold no DB/LLM/signing secrets on host, monitor & rebuild ephemerally |
| Student Code ↔ Hidden Tests | Test-case exfiltration, reward hacking | Single-run inputs only inside sandbox; expected outputs/assertions/rubrics stay in `Assessment Engine`; raw hidden-test outputs withheld; controlled feedback only |
| AI Orchestrator ↔ Retrieved/User Content & LLM | Indirect prompt injection (curriculum docs & code comments), hallucination, PII leakage, runaway cost | Strict instruction/data separation, treat retrieved docs, student code comments, and LLM outputs as untrusted, verify source grounding (refuse missing facts), PII minimization, budget/rate limits, deterministic grading authority |
| Restricted Source ↔ Repo/Product | IP/licensing breach | `curriculum/source/` gitignored; human-reviewed derived content only after clearance |

---

## 6. Future Extension Points

- **New languages (C/C++):** Implement the worker runner interface and add dedicated hardened language container images without changing the frontend contract or core API.
- **New universities:** Add records under `institutions`, `programmes`, and `curriculum_versions` with parameterized credit/elective rules.
- **Horizontal scaling:** Run multiple stateless `FastAPI` replicas behind a load balancer and scale `worker-exec` replicas independently during classroom lab bursts.
- **Service extraction:** Split `mastery` analytics, `ai`, or `curriculum` ingestion only if profiling or team structure demonstrates clear ROI.

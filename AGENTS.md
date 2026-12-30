# AGENTS.md — KIKIZA Engineering Working Agreement

This document is the authoritative engineering contract for AI coding agents and human contributors working inside `D:\KIKIZA`. Read this file and the relevant documents under `docs/` before making changes.

---

## 1. Priority Order

When trade-offs arise, optimize in this exact order:

```text
CORRECTNESS → SECURITY → MAINTAINABILITY → RELIABILITY → PERFORMANCE → USER EXPERIENCE → DEVELOPMENT SPEED
```

Never sacrifice correctness, security, or architectural integrity to appear faster.

---

## 2. Working Cycle

Follow this cycle on every meaningful task:

1. **Understand** — Read the requirement, inspect existing code/docs, map dependencies and boundaries, and list edge cases.
2. **Design** — Compare viable approaches and trade-offs; choose the simplest solution that satisfies real requirements.
3. **Implement** — Make focused, cohesive, minimal changes aligned with existing architecture and conventions.
4. **Verify** — Run relevant tests, type checks, linting, and builds. Add tests for meaningful behavior.
5. **Challenge** — Review your own diff critically as an independent senior engineer. Hunt for bugs, security flaws, race conditions, data integrity issues, and regressions.
6. **Refine** — Fix discovered issues and re-verify.
7. **Report** — Present concrete evidence, verification results, trade-offs, risks, and open decisions.
8. **Commit** — Only when explicitly authorized by the project owner. Never push without explicit approval.

---

## 3. Engineering Philosophy

- Think before implementing. Do not jump straight to code.
- Prefer clarity and explicitness over cleverness.
- Avoid both **underengineering** (ignoring security, typing, validation, or boundaries) and **overengineering** (premature microservices, speculative abstractions, unused dependencies).
- Do not invent missing requirements or silently assume institutional policies. Ask the owner when ambiguity materially affects architecture, security, legal exposure, or UX.
- Never disguise placeholder code as a completed feature. Never leave TODOs for essential logic and report a task as done.

---

## 4. Architecture Quality & Consistency

For every significant change, evaluate:

- Correctness and data consistency.
- Security and trust boundaries.
- Maintainability and module cohesion.
- Reliability and failure recovery.
- Performance under realistic classroom burst loads.
- Scalability and multi-university extensibility.
- Developer experience and operational cost.

Approved architecture baseline (see `docs/architecture/SYSTEM_ARCHITECTURE.md` and `docs/architecture/decisions/`):

- **Modular monolith** initially — do not split into microservices without demonstrated need.
- **Next.js (TypeScript)** frontend.
- **Python / FastAPI** backend (SQLAlchemy 2.x + Alembic).
- **PostgreSQL** as the primary relational database.
- **npm workspaces** initially — do not introduce pnpm, yarn, or another package manager without owner approval.
- **Separately isolated execution worker** for KIKIZA LIVE — **Python first**, designed to extend to C and C++ later.
- **Docker Desktop with WSL2 backend** for local development parity.
- **Redis** only when a justified use case emerges (e.g., high-throughput queues, cross-worker pub/sub, or distributed rate limiting).

Do not silently reverse or bypass any approved ADR.

---

## 5. Research & Technical Accuracy

When working with unfamiliar libraries, APIs, frameworks, or runtime features:

- Verify against official, authoritative documentation before relying on them.
- Check version compatibility against `docs/architecture/TECH_STACK.md`.
- Do not invent API methods, configuration flags, environment variables, or package capabilities.
- Call out deprecated, experimental, or unsupported approaches.
- Clearly distinguish **verified facts**, **recommendations**, and **unvalidated assumptions**.

---

## 6. Implementation Discipline

- Work in small, coherent, independently verifiable milestones tracked in `docs/project/PHASE_TRACKER.md`.
- Read relevant files before modifying them. Never edit blindly.
- Keep functions, classes, and components small, strongly typed, and single-purpose.
- Keep module contracts explicit (Pydantic schemas / OpenAPI / shared TypeScript contracts).
- Reuse existing patterns and utilities instead of duplicating logic.
- Do not modify unrelated files or refactor working modules outside task scope.
- Do not add dependencies without a concrete, justified reason.
- Do not commit secrets, generated clutter, logs, local databases, or protected curriculum source material.

---

## 7. Verification & Testing Standards

- Testing is part of implementation, not an optional final step.
- Use appropriate layers:
  - Unit tests (domain rules, DAG checks, mastery calculations, trace bounding).
  - Contract tests (API and execution-trace schemas).
  - Integration tests (real PostgreSQL migrations, constraints, tenant isolation).
  - Security & boundary tests (negative authorization tests, sandbox escape/DoS attempts, prompt injection).
  - Component & E2E tests (user flows, keyboard/touch/responsive states).
- Test happy paths, invalid inputs, edge cases, and failure modes.
- **Never fabricate or exaggerate test results.** Only report commands that were actually executed and passed.
- If a check cannot be run (e.g., missing tool or service), explicitly report what could not run and why.
- For high-risk changes (auth, tenant isolation, execution sandbox, migrations), recommend an additional independent review.

---

## 8. Security & Privacy Requirements

Security is a design requirement, never an afterthought.

- **Pre-Implementation Threat Modeling (Mandatory):** Before implementing any security-sensitive feature — specifically **authentication**, **multi-tenancy**, **file uploads**, **AI integrations**, and **KIKIZA LIVE execution** — produce and review a documented **threat model and abuse-case checklist** covering trust boundaries, attacker goals, failure modes, and concrete negative tests.
- **KIKIZA LIVE (Arbitrary Code Execution):**
  - **NEVER** execute user-submitted code inside the FastAPI API process or on a Windows host process, and **never** fall back to host execution if the worker or container daemon is unavailable.
  - Separate the trusted **worker coordinator** from the untrusted **sandbox container**. Docker daemon access is effectively root-equivalent on the host — treat it as a host-security boundary and **never** expose it to FastAPI or sandbox containers.
  - Sandbox containers must **never** receive Docker socket mounts, host credentials, application secrets, or unrestricted host mounts. Enforce least-privilege sandboxing: non-root user, read-only root filesystem, bounded ephemeral `/tmp`, `--network=none`, dropped capabilities, `no-new-privileges`, seccomp restrictions, CPU/memory/PID/wall-clock limits, and capped stdout/stderr/trace sizes.
  - Ordinary Docker (`runc`) defaults alone are insufficient for production arbitrary-code execution; production targets require hardened isolation (e.g., gVisor, Firecracker, or Kata Containers) selected via separate evaluation, plus worker-host isolation assuming worst-case compromise.
  - Expected grading outputs, assertions, and rubrics must **never** enter the untrusted sandbox container; only single-run inputs are supplied to student code. Raw hidden-test outputs must not be exposed to students. Validate all worker results as **untrusted data**.
  - Execution tracing must never blindly invoke arbitrary student-defined `__repr__()`, `__str__()`, properties, or methods during serialization.
- **AI Orchestrator:**
  - Treat all LLM outputs, retrieved curriculum content, and user inputs (including student code comments, strings, and identifiers) as **untrusted**.
  - Separate system instructions structurally from retrieved content and user inputs to defend against direct and indirect prompt injection.
  - Require source verification against published curriculum context and explicit refusal to invent missing curriculum facts.
  - Never execute AI-generated code directly on privileged infrastructure, redact or minimize PII before calling external LLM providers, and never rely solely on an LLM for high-stakes grading without deterministic verification.
- **Authentication, Authorization & Multi-Tenancy:**
  - Enforce authentication and authorization centrally on every protected route AND scope every data query by institution/tenant, role, and section ownership.
  - Reinforce ownership with foreign-key/relational integrity and **fail closed** on cross-tenant access (PostgreSQL RLS is a future defense-in-depth option after implementation review, not currently implemented).
  - Write mandatory negative authorization tests proving users cannot access peer data, other institutions, or hidden rubrics.
- **Data Privacy & Intellectual Property:**
  - Protect student academic records, submissions, prompts, and telemetry.
  - **NEVER** commit, upload, reproduce verbatim, or publish restricted UPES academic handbook content (`curriculum/source/`) without explicit permission.
- **Secrets & File Handling:**
  - Never commit `.env` files, API keys, certificates, or tokens.
  - Validate file uploads (size, MIME, content) and store untrusted uploads outside executable paths.

---

## 9. Frontend & Interaction Quality

Follow `docs/design/DESIGN_REQUIREMENTS.md`.

- Deliver the approved dark-first, editorial, high-craft visual direction — avoid generic AI gradients, excessive glassmorphism, or repetitive card grids.
- Preserve clear visual hierarchy, strong typography, deliberate spacing, and negative space.
- Design genuinely responsive layouts: desktop developer ergonomics and touch-first mobile usability (not compressed desktop splits).
- Implement all states intentionally: loading, empty, partial, success, error, timeout, and truncated.
- Accessibility is mandatory: semantic HTML, keyboard navigation, visible focus indicators, sufficient contrast, ARIA where appropriate, and `prefers-reduced-motion` support.
- Apply the nine documented interaction patterns selectively so they aid comprehension and feedback rather than distracting from learning.

---

## 10. Communication & Reporting

For each completed milestone or significant task, report clearly:

1. **What was inspected** (actual files, repo state, environment).
2. **What changed** (exact files added/modified/removed).
3. **Why the approach was chosen** (trade-offs and ADR alignment).
4. **What was verified** (actual commands executed and results).
5. **What could not be verified** (and why).
6. **Outstanding risks, limitations, and assumptions**.
7. **Decisions requiring owner approval** before the next step.

Be precise, honest, and concise. Avoid vague claims such as "everything looks good".

---

## 11. Approval Boundaries

Agents must **NOT**, without explicit owner authorization:

- Push commits or tags to GitHub.
- Create Git commits.
- Delete user data, repositories, or files outside agreed scope.
- Publish, commit, or expose proprietary UPES handbook files or restricted derived material.
- Change approved architectural decisions (ADRs) or package managers.
- Bypass OS security prompts, UAC dialogs, licensing agreements, or access controls.
- Claim planned functionality is implemented or production-ready.

---

## 12. Definition of Done

A milestone is complete only when:

- [ ] Requirements for the milestone are satisfied.
- [ ] Approved architecture and ADRs remain consistent.
- [ ] Relevant verification checks (tests, lint, typecheck, build, or doc/diff review) were executed and passed.
- [ ] Changes were critically self-reviewed for errors, edge cases, and security issues.
- [ ] Critical issues discovered during review are fixed and re-verified.
- [ ] Documentation and `docs/project/PHASE_TRACKER.md` reflect reality.
- [ ] Outstanding risks, limitations, and unverified items are explicitly disclosed.
- [ ] No unrequested files, secrets, or proprietary material are staged or exposed.

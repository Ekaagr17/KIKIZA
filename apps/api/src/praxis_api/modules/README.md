# Future Domain Modules

This directory marks the modular-monolith boundary inside `praxis_api`. Per Milestone 1C scope, **no empty stub packages are created prematurely** — each module is added when its milestone begins, with explicit service interfaces, Pydantic contracts, and tests.

Planned domains (see `docs/architecture/SYSTEM_ARCHITECTURE.md` and `docs/project/PHASE_TRACKER.md`):

- `auth` *(Milestone 2B)* — authentication, sessions, RBAC, fail-closed institution/cohort scoping. Requires pre-implementation threat model.
- `curriculum` *(Milestone 2A)* — multi-university versioned curriculum graph, acyclic prerequisites, provenance, immutable publishing.
- `learning` *(Milestone 3A)* — lesson progression, resume state, links to client-side simulations and exercises.
- `execution` *(Milestones 4A/4B)* — job enqueue/status API & narrow internal worker-coordinator endpoint (**never** executes student code in-process). Requires pre-implementation threat model.
- `assessments` *(Milestone 5A)* — formative checks, debugging tasks, trusted evaluation (expected outputs/rubrics stay outside sandbox; worker outputs validated as untrusted).
- `mastery` *(Milestones 5A/5B)* — append-only learning evidence log & recomputable mastery/retention projections.
- `ai` *(Milestone 6A)* — provider-agnostic grounded Socratic tutoring, indirect prompt-injection defenses, PII minimization. Requires pre-implementation threat model.
- `faculty` *(Milestone 7A)* — section-scoped cohort analytics, assignment authoring, audited overrides.

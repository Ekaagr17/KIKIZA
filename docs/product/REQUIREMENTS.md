# PRAXIS — Product Requirements

> **Status:** Active Implementation (Milestones 1B–2B committed locally; Milestone 2C.1 in progress).
> See `ADR-0008`, `ADR-0009`, and `ADR-0010` for the current streamlined B.Tech CSE scope, session/practice security model, and SSE streaming decision. Institutional policies and specific UPES operational requirements remain **unvalidated** until confirmed with stakeholders.

## Legend & MVP Definitions

- **MVP** — Required for the initial MVP scope (see the two explicit MVP tiers below).
- **Later Phase** — Planned after MVP proves core learning value and reliability.
- **Long-Term** — Strategic ambition requiring validation, scale, or institutional partnerships.
- **`[Unvalidated Assumption]`** — Hypothesis that must be confirmed before committing engineering effort.

### Nine Topic Learning Environment Pillars

PRAXIS turns every B.Tech CSE syllabus topic (`Dashboard → Semester 1–8 → Subject → Unit → Topic`) into an interactive learning environment combining: **Learn**, **Visualize**, **Experiment**, **PRAXIS LIVE**, **Practice**, **Assess**, **Revise**, **AI Tutor**, and **Progress**. Initial local demo focus (Milestone 2A) delivers **Learn**, **Visualize**, light **Experiment**, and formative **Practice** on two synthetic topics before expanding.

### Two Distinct MVP Milestones

> Neither milestone is implemented yet. Defining them separately prevents confusing a working prototype with a pilot-ready system.

1. **Technical MVP — First Demonstrable Vertical Slice**
   A single end-to-end learning slice demonstrating that a student can:
   1. Open a course.
   2. Select a topic.
   3. Study verified learning content.
   4. Interact with a relevant visualization.
   5. Predict Python execution behavior.
   6. Run Python code through isolated **PRAXIS LIVE**.
   7. Inspect a bounded execution trace.
   8. Complete a short assessment.
   9. Have learning evidence recorded.
2. **Pilot-Ready MVP**
   Everything in the Technical MVP **plus** the security, privacy, institutional authorization/tenant-isolation, reliability, hardened production sandbox, observability/recovery, IP clearance, and operational requirements necessary for an approved student pilot.

---

## 1. Core Platform & Identity

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| ID-1 | Account registration, sign-in, sign-out, and secure session management | MVP | Password hashing + secure HTTP-only session or short-lived token flow |
| ID-2 | Role-based access control (`student`, `faculty`, `admin`) scoped by institution | MVP | Server-side enforcement on every protected endpoint |
| ID-3 | Institution and cohort enrollment pinning learners to a `curriculum_version` | MVP | Prevents retroactive breakage when syllabi update |
| ID-4 | Teaching assistant (`ta`) and curriculum author (`author`) granular roles | Later Phase | Section-scoped grading/review permissions |
| ID-5 | University SSO / OIDC / SAML integration | Long-Term | `[Unvalidated Assumption]` Depends on partner IT requirements |
| ID-6 | LMS interoperability (e.g., LTI 1.3 grade passback) | Long-Term | `[Unvalidated Assumption]` Required only if mandated by adopting institutions |

---

## 2. Curriculum Management

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| CUR-1 | Multi-university data model (`institution → programme → curriculum_version → course → unit → topic → learning_outcome`) | MVP | Schema supports multiple universities from day one |
| CUR-2 | Version lifecycle (`draft`, `in_review`, `published`, `archived`) with immutable published snapshots | MVP | Published versions never mutated in place |
| CUR-3 | Prerequisite edge graph validated to be acyclic on publish | MVP | Prevents broken learning sequences |
| CUR-4 | Provenance metadata (source reference, page/section, extraction method, human verification status) | MVP | Protects curriculum accuracy; stores no restricted verbatim text publicly |
| CUR-5 | Authorized internal ingestion/review workflow for a sample course pack | MVP | Semi-automated extraction + mandatory human sign-off |
| CUR-6 | Full faculty/author web UI for editing and reviewing curriculum versions | Later Phase | Beyond initial CLI/review pipeline |
| CUR-7 | Programme-wide accreditation outcome mapping (e.g., PO/PSO alignment reports) | Later Phase | `[Unvalidated Assumption]` Exact reporting format varies by university |
| CUR-8 | Automated diffing and migration tooling between academic-year curriculum versions | Long-Term | Helps migrate cohorts and reuse learning assets safely |

---

## 3. Course & Topic Learning

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| LRN-1 | Course roadmap showing units, topics, prerequisites, and completion/mastery status | MVP | Grounded in pinned `curriculum_version` |
| LRN-2 | Calm, readable learning workspace with structured explanations and worked examples | MVP | Supports keyboard navigation and long study sessions |
| LRN-3 | Persistent reading/lesson progress and resume-where-left-off state | MVP | Cross-device friendly |
| LRN-4 | Embedded interactive simulation slots and linked PRAXIS LIVE exercises | MVP | Context carried cleanly between theory and practice |
| LRN-5 | Student bookmarks, personal notes, and misconception journal | Later Phase | Private per learner unless explicitly shared |
| LRN-6 | Adaptive prerequisite remediation nudges when repeated errors trace upstream | Later Phase | Requires validated mastery signals |
| LRN-7 | Collaborative peer review / structured study spaces | Long-Term | `[Unvalidated Assumption]` Needs moderation & integrity policy |

---

## 4. Interactive Visualizations

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| VIZ-1 | Deterministic, browser-side 2D interactive visualizations built with D3/SVG | MVP | Initial focused set for core CS concepts |
| VIZ-2 | Step forward, step backward, reset, and direct scrubbing controls | MVP | Keyboard accessible and reduced-motion friendly |
| VIZ-3 | Declarative scenario definitions linked to curriculum topic IDs | MVP | Enables reuse without duplicating UI code |
| VIZ-4 | Selective 3D visualizations using Three.js where spatial depth genuinely aids intuition | Later Phase | Provide accessible 2D/text fallback for low-power devices |
| VIZ-5 | Authorable custom visualization presets for faculty lectures | Long-Term | Reuses `simulation-core` state engine |

---

## 5. PRAXIS LIVE (Code Execution & Tracing)

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| LIVE-1 | **Python** code editor, isolated execution worker, stdout/stderr, and error classification | MVP | Approved Python-first rollout (see ADR-0004 & ADR-0005) |
| LIVE-2 | Strict sandbox isolation (trusted coordinator vs. untrusted sandbox; no Docker socket/secrets/host mounts; non-root, `--network=none`, RO rootfs, bounded `tmpfs`, seccomp, CPU/mem/PID/time/output caps) | MVP | Non-negotiable security gate; production requires hardened runtime (gVisor/Firecracker/Kata) evaluated separately |
| LIVE-3 | Structured, versioned, bounded Python execution trace (safe inspection of supported primitives/containers; never blindly invokes student `__repr__()`, properties, or methods; handles recursion, exceptions, large structures, unsupported objects, cycles, and exhaustion) | MVP | Implementation library TBD after Python 3.14 compatibility & security review; golden-trace tests required |
| LIVE-4 | Clear execution state machine and explicit failure/truncation states (`idle`, `queued`, `running`, `succeeded`, `failed`, `timed_out`, `memory_limit_exceeded`, `output_truncated`, `trace_truncated`, `tracer_error`, `sandbox_error`) | MVP | Surfaces queue backpressure, resource limits, and daemon/coordinator failures honestly; never falls back to host execution |
| LIVE-5 | Prediction-before-execution prompt integration for learning exercises | MVP | Directly supports effectiveness metrics |
| LIVE-6 | **C and C++** execution and tracing support via additional isolated worker images | Later Phase | Architecture must keep language runner pluggable from day one |
| LIVE-7 | Memory/pointer visualization for C/C++ and advanced data structures | Later Phase | Dependent on C/C++ tracing stability |
| LIVE-8 | Multi-file projects, stdin replay, and classroom-scale warm sandbox pools | Later Phase | Triggered by real curriculum and burst-load needs |
| LIVE-9 | Additional languages (e.g., Java, SQL, JavaScript) | Long-Term | Driven by verified curriculum demand |

---

## 6. AI-Assisted Learning

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| AI-1 | Provider-agnostic AI Orchestrator boundary with rate limits and token/cost budgets | Later Phase | Keeps LLM vendor replaceable and costs bounded |
| AI-2 | Socratic hints grounded strictly in the active curriculum version and sanitized execution trace | Later Phase | Nudges reasoning rather than revealing full solutions |
| AI-3 | Misconception explanations tied to verified test failures and trace steps | Later Phase | Never overrides deterministic test/compiler output |
| AI-4 | Prompt-injection mitigation (direct & indirect: malicious instructions inside retrieved curriculum docs AND student code comments/strings/identifiers), structural instruction/data separation, PII minimization, and untrusted output validation | Later Phase | Required before enabling AI for real students; never execute AI output or let it mutate privileged state |
| AI-5 | Offline/CI evaluation harness verifying source grounding, explicit refusal to invent missing curriculum facts, injection resilience, and hint quality | Later Phase | Guards against regression on model or prompt updates |
| AI-6 | Institution-selectable/self-hosted model routing for strict data residency | Long-Term | `[Unvalidated Assumption]` Likely needed for enterprise universities |

---

## 7. Practice & Assessments

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| ASM-1 | Formative concept checks and prediction prompts embedded in topics | MVP | Immediate explanatory feedback |
| ASM-2 | Coding exercises evaluated server-side via PRAXIS LIVE against public and hidden test cases | MVP | Single-run inputs may enter sandbox; expected outputs, assertions, and rubrics remain in trusted `Assessment Engine`; raw hidden-test outputs never returned to students; worker results validated as untrusted data |
| ASM-3 | Immutable attempt history and server-side timestamps | MVP | Foundation for mastery evidence and auditability |
| ASM-4 | Debugging tasks (diagnose and fix seeded defects) | MVP | Directly measures debugging effectiveness |
| ASM-5 | Rubric-based assignments, timed quizzes, and faculty override workflows | Later Phase | `[Unvalidated Assumption]` Grading policies vary by instructor |
| ASM-6 | Academic integrity signals (submission patterns, rate anomalies, transparent policy notices) | Later Phase | Human review only; no opaque automated accusations |
| ASM-7 | High-stakes proctored examination support | Long-Term | `[Unvalidated Assumption]` Out of scope unless specifically mandated |

---

## 8. Mastery & Retention Tracking

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| MST-1 | Append-only learning evidence log separated from derived mastery projections | MVP | Allows model improvements without losing history |
| MST-2 | Topic and learning-outcome mastery indicators reflecting accuracy, prediction, and debugging | MVP | Avoids pure time-on-page vanity metrics |
| MST-3 | Delayed-retention review scheduling (spaced resurfacing of previously learned concepts) | Later Phase | Measures durability over days/weeks |
| MST-4 | Transfer-check problems distinguishing memorization from genuine transfer | Later Phase | Paired variants of prior concepts |
| MST-5 | Cross-semester prerequisite readiness diagnostics | Long-Term | Supports early intervention |

---

## 9. Interview & DSA Preparation

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| DSA-1 | Curated DSA practice tracks mapped back to underlying CS curriculum topics | Later Phase | Bridges academic theory and placement readiness |
| DSA-2 | Complexity reasoning prompts (time/space trade-offs) paired with interactive traces | Later Phase | Reuses PRAXIS LIVE and simulations |
| DSA-3 | Mock technical interview workflows with rubric feedback and post-mortems | Long-Term | Evaluated for integrity and AI cost before building |

---

## 10. Faculty Tools

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| FAC-1 | Section/cohort dashboard showing topic and outcome mastery distribution | Later Phase | Strictly scoped to instructor's assigned sections |
| FAC-2 | Misconception hotspot summary aggregated from anonymized/scoped attempts | Later Phase | Helps instructors target lecture time |
| FAC-3 | Assignment, rubric, and hidden test-case authoring UI | Later Phase | Clear `draft` vs. `published` state indicators |
| FAC-4 | Submission inspection (code, trace, test outcomes) and manual grade override | Later Phase | Full audit trail on overrides |
| FAC-5 | Curriculum verification and CSV/report export | Long-Term | Respects student privacy and institutional export policies |

---

## 11. Administration & Institutional Management

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| ADM-1 | Minimal seed/CLI admin tooling for creating institutions, cohorts, and user roles | MVP | Avoids building a full CMS prematurely |
| ADM-2 | Audit logging for role changes, grade overrides, and curriculum publishing | Later Phase | Append-only operational accountability |
| ADM-3 | Self-service institution onboarding, quota management, and billing/plan controls | Long-Term | `[Unvalidated Assumption]` Depends on business model |

---

## 12. Privacy, Accessibility & Security

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| SEC-1 | Strict protection of proprietary source handbooks (local, gitignored, no public verbatim output) | MVP | Immediate legal/IP requirement |
| SEC-2 | Tenant-scoped and role-scoped authorization (fail closed on cross-tenant access, FK/relational ownership integrity, mandatory negative authorization tests) | MVP | Prevents cross-student and cross-institution leakage; PostgreSQL RLS planned as optional later defense-in-depth (not yet implemented) |
| SEC-3 | Input validation, parameterized DB queries, CSRF/CORS protection, secure headers, rate limits | MVP | Standard web security baseline |
| SEC-4 | Secrets isolated in environment configuration; never committed or logged | MVP | Enforced via `.gitignore` and review |
| SEC-5 | Accessibility baseline: semantic HTML, keyboard access, visible focus, contrast, `prefers-reduced-motion` | MVP | Target WCAG 2.1 AA baseline |
| SEC-6 | Student data privacy compliance review (e.g., India DPDP Act & university policies) | Later Phase | `[Unvalidated Assumption]` Requires legal review before broad pilot |
| SEC-7 | Data export, retention, and account-deletion workflows | Later Phase | Privacy-by-design lifecycle |
| SEC-8 | Hardened production sandbox isolation (gVisor, Firecracker, or Kata) + independent pen-test | Later Phase | Required prior to untrusted public traffic |

---

## 13. Mobile Experience

| ID | Requirement | Horizon | Notes |
|---|---|---|---|
| MOB-1 | Genuinely responsive, touch-first layouts for dashboards, lessons, checks, and mastery views | MVP | Not a shrunk desktop split-pane |
| MOB-2 | Touch targets ≥44×44px, readable line lengths, and virtual-keyboard-safe controls | MVP | Essential for phone/tablet study sessions |
| MOB-3 | Graceful mobile experience for PRAXIS LIVE (tabbed code/output/trace inspection, clear desktop recommendation for complex edits) | MVP | Prioritize readability and trace stepping on small screens |
| MOB-4 | Offline-friendly lesson reading / installable PWA | Long-Term | Evaluate demand after web pilot |

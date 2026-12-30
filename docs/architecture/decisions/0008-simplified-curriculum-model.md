# ADR-0008: Simplified 9-Table B.Tech CSE Curriculum Model & Demo Content Separation

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

An earlier Milestone 2A draft proposed 20 tables with generalized multi-university, campus, department, academic-year, trimester/quarter, course-vs-subject, and revision-bridge hierarchies before a single student could study a topic.

The owner refocused KIKIZA around the actual initial student product: B.Tech CSE students moving straight from **Dashboard → Semester (1–8) → Subject → Unit → Topic → Complete Topic Learning Environment** (`Learn`, `Visualize`, `Experiment`, `KIKIZA LIVE`, `Practice`, `Assess`, `Revise`, `AI Tutor`, `Progress`).

## Decision

1. **Adopt a focused 9-table curriculum & provenance schema** in PostgreSQL 18 (using native `uuidv7()`, `TEXT + CHECK`, and explicit constraint names):
   - `curriculum_versions` (carries `programme_key` default `'btech-cse'` and `is_demo` flag)
   - `semesters` (`1–8` per curriculum version)
   - `subjects` (merges catalog + offering metadata)
   - `units`
   - `topics` (with optional nullable `canonical_key` for future cross-subject reuse)
   - `topic_prerequisites` (self-loop `CHECK` + transactional `WITH RECURSIVE` DAG cycle check with advisory lock)
   - `topic_content_blocks` (`pillar IN ('learn','visualize','experiment','practice','revise')`, `origin_kind IN ('authored','demo','ai_draft')`, `status IN ('draft','reviewed','published')`)
   - `curriculum_sources` (metadata only — never stores PDF bytes or raw copyrighted text)
   - `curriculum_source_refs` (typed nullable FKs with `num_nonnulls(...) = 1` check)
2. **Separate official syllabus records from learning content and AI drafts:** `semesters`/`subjects`/`units`/`topics` represent syllabus structure; `topic_content_blocks` holds learning material. Student-facing reads enforce `status = 'approved'` across the syllabus chain and `status = 'published'` + `origin_kind != 'ai_draft'` on content blocks.
3. **Prioritize a local, clearly labelled interactive demonstration experience first:** Read-only demo endpoints serve one synthetic subject (`CS Foundations (Demo)`), one unit, and two topics (`Linear Search` and `Binary Search`) marked `is_demo = true` / `origin_kind = 'demo'`. Real authentication and server-graded/saved student progress follow in **Milestone 2B** — no fake production auth or unauthenticated write endpoints are exposed.

## Alternatives Considered

1. **Implement the 20-table multi-university schema immediately:** Rejected — premature institutional complexity delaying the core interactive learning experience.
2. **Skip provenance and version/status checks to go faster:** Rejected — weakens legal/IP boundaries, allows unverified or AI-generated text to masquerade as official curriculum, and risks painful refactors.
3. **Block Milestone 2A demo experience on authentication:** Rejected — delays validating the core interactive Binary Search learning experience; demo progress is explicitly browser-local until Milestone 2B.

## Consequences

- **Positive:** Fast path to a high-craft interactive lesson; every table maps cleanly to real student UX or essential provenance/integrity guarantees; preserves upgrade paths (`programme_key`, `canonical_key`, separate `topic_content_blocks`, `origin_kind` guardrail).
- **Negative / Risk:** Multi-university institutional hierarchies, `learning_outcomes` (PO/CO), and multi-reviewer `curriculum_reviews` logs are intentionally deferred until actual demand arrives.
- **Mitigation:** Keep migrations clean and additive; keep real `users` and server-side graded attempts explicitly scoped to Milestone 2B.

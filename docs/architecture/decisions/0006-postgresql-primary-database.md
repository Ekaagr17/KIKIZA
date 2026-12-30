# ADR-0006: PostgreSQL as the Primary Database

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

KIKIZA manages deeply relational, integrity-sensitive data: multi-university hierarchies, immutable curriculum versions, prerequisite graphs, enrollments, assessments, append-only mastery evidence, execution jobs, and audit logs. It also benefits from flexible metadata fields (e.g., simulation configurations and versioned trace summaries).

## Decision

Use **PostgreSQL** (target **18.x** major version, supported through November 2030) as the single primary database, accessed through **SQLAlchemy 2.x** and migrated via **Alembic**. Use `JSONB` selectively for semi-structured metadata while keeping core entities normalized with foreign keys and constraints. Start with PostgreSQL-backed job queueing and defer **Redis** until a demonstrated throughput or pub/sub need emerges.

## Alternatives Considered

1. **Document DB (e.g., MongoDB):** Rejected — weaker cross-entity integrity for multi-version curricula, prerequisites, enrollments, and audited grading.
2. **SQLite:** Rejected for primary architecture — inadequate concurrency, multi-tenant features, and parity with production deployment.
3. **PostgreSQL + Redis + Vector DB from day one:** Rejected — premature operational complexity without measured load or active RAG needs.

## Consequences

- **Positive:** Strong ACID guarantees, mature relational + `JSONB` hybrid modeling, optional Row-Level Security (RLS) for defense-in-depth multi-tenancy, and minimal initial infrastructure footprint.
- **Negative / Risk:** Requires disciplined migration management and careful handling of large blobs (keep oversized traces/assets out of hot rows, offloading to object storage later if needed).

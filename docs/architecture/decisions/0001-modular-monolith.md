# ADR-0001: Modular Monolith Architecture Initially

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

PRAXIS will eventually span curriculum management, learning delivery, interactive simulations, code execution tracing, assessments, mastery analytics, AI tutoring, and faculty/admin tooling. Early-stage projects face a choice between microservices from day one or a structured modular monolith (with explicit security isolation only where truly required).

## Decision

Build the core PRAXIS backend as a **modular monolith** inside a single Python/FastAPI service with clear internal domain boundaries (`auth`, `curriculum`, `learning`, `execution`, `assessments`, `mastery`, `ai`, `faculty`). Only the untrusted code-execution runtime (**PRAXIS LIVE**) is separated into an independent worker process/trust boundary (see ADR-0005).

## Alternatives Considered

1. **Microservices from day one:** Rejected — adds network failure modes, distributed tracing, deployment complexity, duplicated schemas, and cross-service transactions long before scale or team size justifies them.
2. **Unstructured single monolith:** Rejected — tightly coupled handlers make testing, multi-tenant auditing, and future extraction painful.

## Consequences

- **Positive:** Simpler local development, single transactional database, straightforward refactoring, faster verification, lower operational cost.
- **Positive:** Explicit module interfaces preserve clean extraction paths if a domain later requires independent scaling.
- **Negative / Risk:** Requires discipline to avoid cross-module database shortcuts and circular imports. Enforced through code review and module structure conventions.

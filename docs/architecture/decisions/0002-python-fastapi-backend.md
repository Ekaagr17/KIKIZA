# ADR-0002: Python and FastAPI for the Backend

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

KIKIZA needs a typed, maintainable HTTP/streaming API that integrates naturally with PostgreSQL, future authorized curriculum extraction/processing pipelines, analytics/mastery modeling, AI orchestration, and Python-first code execution tooling. The frontend uses TypeScript/Next.js.

## Decision

Use **Python** with **FastAPI** (paired with **Pydantic v2**, **SQLAlchemy 2.x**, and **Alembic**) for the backend API. Generate shared TypeScript client types from FastAPI's **OpenAPI 3.1** specification to keep frontend/backend contracts strictly aligned.

## Alternatives Considered

1. **TypeScript / Node.js backend (Fastify / NestJS):** Strong shared language with the frontend, but separates backend services from Python's mature ecosystem for document processing, scientific/analytics tooling, and AI SDKs.
2. **Go / Rust backend:** Strong performance and concurrency, but higher early iteration cost and weaker ergonomics for rapid curriculum/AI/analytics evolution.

## Consequences

- **Positive:** Strong fit for curriculum pipelines, AI orchestration, and Python-first execution tooling; automatic OpenAPI 3.1 generation; mature async ORM and migration ecosystem.
- **Negative / Risk:** Dual-language stack (TypeScript + Python) requires disciplined contract generation and separate lint/typecheck/test pipelines.
- **Mitigation:** Pin compatible versions (Python 3.14.x, Pydantic v2.12+, SQLAlchemy 2.0.41+, Alembic 1.20.0+) and automate OpenAPI-to-TS type checks in CI.

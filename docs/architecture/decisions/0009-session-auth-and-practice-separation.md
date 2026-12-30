# ADR-0009: Opaque Server-Side Sessions, Same-Origin Proxy & Answer-Hidden Practice Separation

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

Milestone 2B adds real student accounts, persistent topic progress, and graded practice history on top of the existing Milestone 2A foundation (`Next.js 16`, `FastAPI`, `PostgreSQL 18`, `SQLAlchemy 2.x`).

Key requirements:
- No plaintext passwords, no tokens in `localStorage`, strict `HttpOnly` cookies (`__Host-` in production), CSRF defense, and zero cross-student data access.
- Never expose correct answers or explanations before assessment submission.
- Preserve the existing Milestone 2A unauthenticated local demo experience (especially the Binary Search visualizer) completely separate from authenticated progress.
- Keep the existing modular monolith without introducing Redis, JWT infrastructure, or microservices.

## Decision

1. **Opaque server-side sessions in PostgreSQL (`user_sessions`) instead of JWTs:**
   - Generate 256-bit tokens (`secrets.token_urlsafe(32)`); store only SHA-256 hex `token_hash` in PostgreSQL.
   - Instant revocation on logout, `logout-all`, and password change; 7-day absolute TTL and 24-hour idle timeout (throttled `last_seen_at` writes).
   - Store a per-session random `csrf_token` (useless without the `HttpOnly` cookie), returned via auth JSON responses and held in React memory only.
2. **Same-origin Next.js rewrite proxy (`/api/v1/:path*`):**
   - Browser communicates strictly with one origin (`credentials: "same-origin"`); FastAPI keeps `allow_credentials=False`.
   - Production uses `__Host-kikiza_session` (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`).
3. **Argon2id with bounded concurrency (`argon2-cffi >= 25.1.0`):**
   - Run off the asyncio event loop via `asyncio.to_thread`, guarded by an `asyncio.Semaphore` with bounded wait timeout returning `503` + `Retry-After` on saturation so concurrent logins cannot exhaust RAM.
4. **PostgreSQL-backed rate limiting & explicit CLI cleanup:**
   - Atomic upsert buckets (`auth_rate_limit_buckets`) keyed by SHA-256 hashes (no raw IP/email stored; no Redis).
   - Idempotent maintenance CLI script `apps/api/scripts/cleanup_auth_state.py` removes expired/stale sessions and buckets (no background daemon).
5. **`practice_questions` as single source of truth for MCQs:**
   - Separate graded `practice_questions` table (`UNIQUE (topic_id, sequence_order)`, `correct_option_index` bounds `CHECK`).
   - `GET /topics/{slug}/questions` never exposes `correct_option_index` or `explanation`; `GET /topics/{slug}` redacts answer keys from `pillar="practice"` blocks as defense-in-depth.
   - Signed-out demo uses stateless `POST /practice/check` (instant server-verified feedback, zero DB writes); signed-in students use `POST /questions/{id}/attempts` (immutable `question_attempts` with `BEFORE UPDATE` trigger).
6. **Complete separation of demo vs. authenticated progress:**
   - Local `localStorage` completion is never auto-synced upon sign-in or registration.

## Alternatives Considered

1. **JWT access + refresh tokens:** Rejected — harder instant revocation, key-rotation overhead, and unnecessary complexity for a same-origin web modular monolith.
2. **Cross-port CORS with `allow_credentials=True`:** Rejected — exposes broader CORS surface and breaks when developers mix `localhost` and `127.0.0.1`.
3. **Redis-backed sessions / rate limiting:** Rejected — contradicts approved deferred-Redis baseline when PostgreSQL 18 handles early classroom load cleanly.
4. **Keeping MCQ answers inside `topic_content_blocks` for demo mode:** Rejected — leaks answers on `GET /api/v1/topics/{slug}` and creates duplicate drifted question data.

## Consequences

- **Positive:** Simple, auditable, immediately revocable sessions; zero answer leakage on any `GET`; zero extra runtime services; safe local demo parity.
- **Negative / Risk:** Every authenticated request incurs a lightweight indexed DB lookup (negligible at early scale); email verification, password recovery, account deletion, and revisiting `409` registration enumeration remain mandatory before public launch.

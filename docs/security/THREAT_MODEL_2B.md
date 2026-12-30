# Threat Model & Abuse-Case Checklist — Milestone 2B (Identity, Auth & Student Progress)

> **Status:** Active Pre-Implementation Threat Model (per `AGENTS.md` §8)
> **Scope:** Student registration, login, logout, password change, opaque cookie sessions, CSRF protection, PostgreSQL-backed auth throttling, server-graded practice assessments, persistent student progress, and Next.js same-origin proxy.
> **Out of scope (deferred, NOT implemented in 2B):** Email verification (SMTP), self-serve account deletion, password recovery / reset, multi-university tenancy, faculty authoring, KIKIZA LIVE execution, and Redis.

---

## 1. Trust Boundaries

1. **Untrusted Browser / Client Code:** Cookies, headers, request bodies, query parameters, `user_id`/`student_id` claims, `localStorage`, and `next` redirect URLs are all untrusted.
2. **Next.js Proxy & SSR Layer (`apps/web`):** Forwards same-origin `/api/v1/*` requests and cookies. It is **never** trusted to assert identity, ownership, or role — FastAPI always re-validates.
3. **FastAPI Auth & Authorization Layer (`apps/api`):** Sole source of `current_user` identity and authorization decisions. Every protected route requires the session dependency (`require_current_user`).
4. **PostgreSQL 18 Database:** Enforces relational ownership (`FK`), uniqueness, `CHECK` invariants (ordering, option-index bounds, email normalization, session expiry, progress state consistency), and `question_attempts` update immutability trigger.

---

## 2. Threats, Mitigations & Mandatory Negative Tests

| # | Threat / Abuse Case | Mitigation | Verification / Negative Test |
|---|---|---|---|
| **T1** | **Credential stuffing & brute-force login/register** | Argon2id (`to_thread`), **bounded concurrency semaphore** (caps simultaneous RAM usage + fast-fail `503` + `Retry-After` on saturation), PostgreSQL `auth_rate_limit_buckets` atomic upsert (`login`: `10/15m` email + `30/15m` IP; `register`: `5/h` IP; `change-password`: `5/15m` user; `practice/check`: `60/m` IP). Does not blindly trust `X-Forwarded-For`. | Test exceeding rate limits → `429` + `Retry-After`. Test semaphore saturation → `503`. Benchmark concurrent Argon2id operations on Python `3.14.10`. |
| **T2** | **Plaintext password, session token, or CSRF token leakage** | Only Argon2id PHC string stored in `users.password_hash`; only SHA-256 hex stored in `user_sessions.token_hash`; `bucket_key` is SHA-256 hex (no raw IP/email in throttle table). API logging never emits headers, cookies, CSRF tokens, or bodies; error handlers never echo request input/secrets. Frontend keeps `csrfToken` in React memory only (never `localStorage`/`sessionStorage`). | Assert DB rows never hold raw passwords or session tokens; assert response bodies, error envelopes, and logs exclude hashes, raw cookies, and unexpected CSRF token echoes. |
| **T3** | **Session fixation / stale cookie replay** | Always mint a brand-new `user_sessions` row and token on login/register (revoking any prior session cookie presented). Absolute TTL `7d` + idle timeout `24h` (`last_seen_at` updated throttled every `5m`). Logout sets `revoked_at`; password change revokes all other sessions and rotates current session cookie. | Reuse pre-login, post-logout, expired, idle-expired, and revoked cookies → `401`. Assert token rotates on login and password change. |
| **T4** | **CSRF (state-changing & login CSRF)** | Same-origin Next.js rewrite proxy; FastAPI CORS stays `allow_credentials=False`. Authenticated unsafe routes (`POST`/`PUT`/`PATCH`/`DELETE`) enforce matching `Origin` (or `Referer` origin), reject `Sec-Fetch-Site: cross-site`, and require session-bound `X-CSRF-Token` validated via `hmac.compare_digest`. Pre-session `register`/`login`/`practice/check` enforce Origin + `Content-Type: application/json`. | Authenticated `POST`/`PUT`/`PATCH` missing `X-CSRF-Token`, wrong `X-CSRF-Token`, foreign `Origin`, or `Sec-Fetch-Site: cross-site` → `403`. Login with foreign `Origin` → `403`. |
| **T5** | **Cross-student data access (IDOR / BOLA)** | Never accept `user_id`/`student_id` in request schemas. Every query scopes strictly by `user_id = current_user.id` from server session dependency. Foreign resource lookups return `404`. | Student A attempts to pass Student B's `user_id` in body/query → ignored/rejected (`422` for extra field). Student A's `/me/progress` and `/me/attempts` never contain Student B's data. |
| **T6** | **Privilege escalation via registration or profile update** | `role` hardcoded to `'student'` in service layer; all request schemas set `extra="forbid"`. Profile update (`PATCH /auth/me`) accepts only `display_name`. | Send `role: "admin"`, `is_active: false`, or `user_id` in `/auth/register` or `PATCH /auth/me` → `422`. |
| **T7** | **Premature answer or explanation leakage** | `GET /api/v1/topics/{slug}/questions` strictly omits `correct_option_index` and `explanation`. `GET /api/v1/topics/{slug}` strips `correctIndex`/`explanation` from any `pillar="practice"` block as defense-in-depth. Explanations and `is_correct` are returned **only** in `POST` submission responses. | Assert `correctIndex`, `correct_option_index`, and `explanation` never appear anywhere in `GET` JSON payloads (demo or authenticated). |
| **T8** | **Open redirect via `?next=` after auth** | Allowlist helper accepts only relative paths starting with a single `/` (rejects `//`, `/\`, scheme URLs, control characters); falls back to `/progress`. | Unit + E2E tests for `https://evil.test`, `//evil.test`, `/\evil.test`, `\n` → redirects to `/progress`. |
| **T9** | **User enumeration & timing oracle** | Login performs constant-time dummy Argon2id verification on unknown email and returns generic `401 Invalid email or password`. **Accepted trade-off (2B):** Registration returns `409 Conflict` for duplicate email to support clear UX while SMTP/email verification is deferred; mitigated by IP rate limiting (`5/h`). **Must be revisited before public launch.** | Assert unknown-email and wrong-password login return identical HTTP status & error message. Document `409` enumeration trade-off clearly. |
| **T10** | **Argon2id memory exhaustion / DoS & password input DoS** | Enforce `12 <= len(password) <= 128` Unicode code points (before Argon2id runs) and guard concurrent Argon2id calls with an `asyncio.Semaphore` + bounded wait timeout returning `503` + `Retry-After`. | Test `11`-char and `129`-char passwords → `422`. Verify Unicode passphrase accepted. Test concurrent Argon2id memory bound via benchmark script & unit test. |
| **T11** | **Draft / `ai_draft` question exposure or grading** | Student question list, stateless `/practice/check`, and persistent `/questions/{id}/attempts` enforce `status = 'published' AND origin_kind <> 'ai_draft'` plus approved syllabus hierarchy. | Query/submit draft or `ai_draft` question → `404`. |
| **T12** | **Insecure cookie configuration in production** | Startup validator fails closed when `KIKIZA_ENV == "production"` if `cookie_secure` is `False` or `allowed_origins` contains `*` or non-HTTPS origins. When `cookie_secure=True`, cookie name is `__Host-kikiza_session` with `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and **no `Domain` attribute**. | Unit tests verifying `Settings` rejects insecure prod configs and inspecting raw `Set-Cookie` header attributes in both dev (`kikiza_session`) and secure (`__Host-kikiza_session`) modes. |
| **T13** | **XSS & token storage safety** | Zero `dangerouslySetInnerHTML`; `HttpOnly` blocks JS cookie reads; `csrfToken` lives strictly in React component memory; `X-Content-Type-Options: nosniff` + `X-Frame-Options: DENY`. | Playwright asserts `localStorage` contains no auth/CSRF tokens and `document.cookie` does not contain the session cookie. |
| **T14** | **Tampered / out-of-bounds practice attempts** | `is_correct` computed strictly server-side; `question_attempts` has `CHECK (selected_option_index >= 0)` + service check `< len(options_json)` (`422`); no `UPDATE`/`DELETE` routes; PostgreSQL `BEFORE UPDATE` trigger prevents mutating recorded attempts (while still permitting `ON DELETE CASCADE` for future account deletion). | PG integration test proving `UPDATE question_attempts` fails at DB level; API test proving `-1` and `>= len(options)` return `422`. |

---

## 3. Mandatory Pre-Public-Launch Deferrals

The following items are **intentionally deferred in Milestone 2B** (local/dev milestone) and **must be implemented before any public student launch or pilot**:

1. **Email verification** (requires provisioned SMTP / transactional email provider).
2. **Password recovery / reset flow** (time-limited, single-use hashed tokens delivered via verified email).
3. **Self-serve account deletion & data export** (`ON DELETE CASCADE` FKs from `users` are already in place to support this cleanly; confirm retention policy for institutional/anonymized analytics).
4. **Revisit registration `409 Conflict` email-enumeration risk** once email verification is live (switch to neutral verification-email response).
5. **Independent security review & production CSP/HSTS headers** (configured at TLS-terminating reverse proxy / app layer in production).
6. **Trusted proxy `X-Forwarded-For` configuration** (needed once deployed behind a reverse proxy/load balancer so per-IP throttling sees real client IPs without spoofing).

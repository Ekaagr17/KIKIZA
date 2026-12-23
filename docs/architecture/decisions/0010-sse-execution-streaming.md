# ADR-0010: Server-Sent Events (SSE) for PRAXIS LIVE Execution Streaming

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

Earlier planning considered HTTP polling (`300–500 ms`) for checking PRAXIS LIVE job status and trace completion. The owner rejected HTTP polling and directed that PRAXIS LIVE stream execution status and bounded trace updates using **Server-Sent Events (SSE)** — without introducing Redis or unnecessary WebSocket complexity.

## Decision

1. **Command / Stream split:**
   - **Commands** use ordinary authenticated HTTP with CSRF protection:
     - `POST /api/v1/execution/jobs` — enqueue execution job (`202 Accepted`, returns `job_id`).
     - `POST /api/v1/execution/jobs/{job_id}/cancel` — request cancellation of a queued/running job owned by the student.
   - **Updates** use an authenticated **SSE stream**:
     - `GET /api/v1/execution/jobs/{job_id}/events` (`Content-Type: text/event-stream`).
2. **PostgreSQL-backed notification (no Redis):**
   - When job state transitions are committed by FastAPI, emit `NOTIFY praxis_exec_job_<safe_uuid_hex>` (or a single shared channel `praxis_exec_jobs` with `{ job_id, seq, status }` payload, filtering per subscriber in memory on the API worker so connection count stays bounded!).
   - Use a single dedicated lightweight async `LISTEN` connection per API process (reconnecting safely on drop) fanning out internally to active SSE subscribers, **always backed by an initial/re-check DB read** so missed notifications during reconnect can never drop a terminal state.
3. **Reliability & wire semantics:**
   - Monotonic integer **`id:`** per job event (`seq`), supporting **`Last-Event-ID`** resume/reconnect replay from PostgreSQL.
   - Explicit event types: `status`, `trace_ready`, `output_chunk` (if streamed), `terminal`, `heartbeat`.
   - Comment/heartbeat keep-alive (`: keep-alive\n\n` every `15s`) to keep proxies alive.
   - Clean termination immediately after emitting the terminal state (`succeeded | failed | timed_out | memory_limit_exceeded | output_truncated | trace_truncated | tracer_error | sandbox_error | worker_unavailable | cancelled`).
4. **Security & strict ownership scoping:**
   - Every SSE request authenticates the `HttpOnly` session cookie and verifies `execution_jobs.user_id = current_user.id` (`404` otherwise — identical for non-existent and foreign jobs).
   - Never include source tokens, CSRF tokens, session IDs, hidden test inputs/expected outputs, raw hidden outputs, or other students' job IDs in SSE frames or `NOTIFY` payloads (`NOTIFY` carries minimal ID/seq/status metadata only, never student code or output!).
   - Enforce a per-user active SSE connection cap (e.g., max `4` open streams) and server-side max stream lifetime (e.g., `60s`, client reconnects with `Last-Event-ID` if still running).
5. **Proxy buffering & timeout behavior:**
   - Set response headers: `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, and `X-Accel-Buffering: no`.
   - In Next.js/reverse proxies, ensure the SSE route is not buffered or gzip-compressed (`Content-Encoding: identity`), and configure proxy read timeouts above the `15s` heartbeat interval (e.g., `>= 90s`).
   - WebSockets remain deferred unless bidirectional real-time PTY interaction becomes a justified future requirement.

## Alternatives Considered

1. **HTTP Polling (`300–500 ms`):** Rejected by owner — unnecessary request churn and latency compared to unidirectional SSE.
2. **WebSockets:** Rejected for v1 — unnecessary bidirectional protocol overhead when job submission/cancellation are ordinary REST commands and execution updates are server-to-client.
3. **Redis Pub/Sub:** Rejected — unnecessary infrastructure when PostgreSQL `LISTEN/NOTIFY` + DB-backed replay satisfies early classroom loads cleanly.

## Consequences

- **Positive:** Real-time status/trace updates with native browser `EventSource` reconnect (`Last-Event-ID`), minimal wasted traffic, zero Redis/WebSocket dependencies, clean separation of commands vs. stream.
- **Negative / Risk:** Proxies and Next.js rewrites can buffer SSE responses if misconfigured; requires explicit integration + E2E verification during Milestone **4A/4B** (and dedicated `LISTEN` reconnect handling).

# PRAXIS — Zero-Cost Deployment & Operations Runbook

> **Status:** Ready Blueprint — **Nothing is deployed publicly, no accounts have been created, and no purchases have been made.**
> **Budget:** ₹0 / zero-card MVP baseline (with documented upgrade path when ready).
> **Public code execution:** **DISABLED** (`PRAXIS_EXECUTION_ENABLED="false"`, `PRAXIS_HARDENED_RUNTIME_CONFIRMED="false"`).
> **Source of truth:** Every environment variable, endpoint, header, migration, and CI check below is verified directly against the current repository (`apps/api/src/praxis_api/core/config.py`, `apps/api/src/praxis_api/main.py`, `apps/web/next.config.ts`, `.github/workflows/ci.yml`, `docs/security/THREAT_MODEL_2B.md`, and `docs/security/MILESTONE_4A_SECURITY_AUDIT.md`).

---

## 1. Zero-Rupee Architecture Summary

```text
Student Browser (HTTPS)
        │
        ▼
Vercel Hobby (apps/web — Next.js App Router, free .vercel.app TLS)
  └─ Same-origin rewrite: /api/v1/:path* ──► https://<praxis-api>.onrender.com/api/v1/:path*
     (Note: /internal/v1/worker/* is NEVER rewritten or exposed to browsers.)
        │
        ▼
Render Free Web Service (apps/api — FastAPI + Uvicorn, no credit card, sleeps after 15m idle)
  └─ Blueprint template: infra/render.yaml
  └─ Execution DISABLED: PRAXIS_EXECUTION_ENABLED="false"
        │
        ▼ (TLS, postgresql+psycopg://...sslmode=require)
Neon Free PostgreSQL 18 (1 GB persistent DB, auto-sleeps after 5m, ~1-2s wake, no 30-day expiry)
```

| Layer | Recommended Zero-Cost Choice | Key Operational Limits | Alternative / Upgrade Path |
|---|---|---|---|
| **Frontend (`apps/web`)** | **Vercel Hobby** (free `.vercel.app` HTTPS) | Non-commercial/personal terms; verify institutional policy before any university pilot | Cloudflare Pages (`.pages.dev`) via OpenNext adapter |
| **Backend (`apps/api`)** | **Render Free Web Service** (`infra/render.yaml`) | **No card required**, 750 instance-hrs/mo, ~512 MiB RAM, **sleeps after 15 min idle** (~50–60s cold start), no `preDeployCommand` | **Oracle Cloud Always Free ARM** (up to 4 OCPU / 24 GB RAM, 24/7 never sleeps; requires card verification & regional capacity) |
| **Database (`PostgreSQL 18`)** | **Neon Free** | 1 GB/project, auto-sleeps after 5 min (~1–2s wake), persistent (no 30-day expiry, no 7-day manual pause) | **Aiven Free PG** (1 GB always-on, zero cold start) — **Never** use Render Free PG (expires in 30 days) |
| **Public Execution** | **Disabled** (until hardened runtime approved) | `PRAXIS_EXECUTION_ENABLED="false"` enforced by `config.py` production validator | See **§7 Decision Matrix** (Modal Starter gVisor, Oracle ARM + `runsc`, or optional ungraded client-side Pyodide) |

### Upgrade Path: Oracle Cloud Always Free ARM (24/7 VM)

When ready to graduate from Render Free cold starts (and if card verification + ARM capacity succeed):
1. Provision a minimal Ubuntu ARM VM for the **API + reverse proxy** (Caddy/Nginx with automatic Let's Encrypt TLS).
2. Keep PostgreSQL either on **Neon Free / Aiven Free** or on a dedicated hardened backup schedule if self-hosted.
3. **Never** run untrusted student code sandboxes on the same VM as the API or database — place any execution coordinator (`runsc` / gVisor) on a **separate, disposable, network-isolated worker VM** (per `MILESTONE_4A_SECURITY_AUDIT.md` F-09).
4. Set `PRAXIS_API_INTERNAL_URL` in Vercel to point to the Oracle HTTPS domain and keep the exact same security headers and cookie rules below.

---

## 2. HTTPS, Same-Origin Cookie & CORS Topology

PRAXIS intentionally avoids cross-origin credentialed cookies. Both development and production rely on the **Next.js same-origin rewrite proxy** defined in `apps/web/next.config.ts`:

```text
Browser  ──(same-origin HTTPS)──►  https://<app>.vercel.app/api/v1/*
                                       │ (server-side rewrite)
                                       ▼
                                   ${PRAXIS_API_INTERNAL_URL}/api/v1/*
```

### Verified Security Guarantees (`apps/api/src/praxis_api/main.py` & `auth/dependencies.py`)

- **Cookie name & attributes:** When `PRAXIS_COOKIE_SECURE=true` (mandatory when `PRAXIS_ENV=production`), `Settings.session_cookie_name` returns **`__Host-praxis_session`** with:
  - `HttpOnly`
  - `Secure`
  - `SameSite=Lax`
  - `Path=/`
  - **No `Domain` attribute** (required by the `__Host-` prefix specification so subdomains cannot overwrite or read the cookie).
- **CORS stays credential-free:** `CORSMiddleware` is configured with `allow_credentials=False`, `allow_origins=cfg.cors_origins_list`, and explicit headers (`Content-Type`, `X-Request-ID`, `X-CSRF-Token`).
- **Production fail-closed checks:** `config.py` refuses to boot when `PRAXIS_ENV=production` if:
  - `PRAXIS_COOKIE_SECURE` is `false`.
  - `PRAXIS_CORS_ORIGINS` is empty, contains `*`, or contains any non-`https://` origin.
  - `PRAXIS_SESSION_IDLE_HOURS > PRAXIS_SESSION_TTL_HOURS`.
  - `PRAXIS_EXECUTION_ENABLED=true` without `PRAXIS_HARDENED_RUNTIME_CONFIRMED=true`.
- **CSRF & Origin validation:** Unsafe routes verify `Sec-Fetch-Site != cross-site`, match `Origin`/`Referer` against `PRAXIS_CORS_ORIGINS` (plus `{scheme}://{Host}`), and authenticated unsafe routes require session-bound `X-CSRF-Token` validated via `hmac.compare_digest` (kept strictly in React memory — never `localStorage`).
- **Proxy isolation:** `apps/web/next.config.ts` rewrites **only** `/api/v1/:path*`. The worker route `/internal/v1/worker/*` is never proxied through the frontend.
- **Response security headers:** Middleware attaches `X-Request-ID`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Cache-Control: no-store` on `/api/v1/auth/`, `/api/v1/me/`, `/api/v1/execution/`, and `/internal/v1/worker/` (unless already set, preserving SSE `no-cache, no-transform`).

### Deployment Checklist for Vercel + Render Topology

1. Set **`PRAXIS_API_INTERNAL_URL`** in Vercel project settings to `https://<your-render-service>.onrender.com` (no trailing slash).
2. Set **`PRAXIS_CORS_ORIGINS`** in Render to the exact frontend origin(s), e.g. `https://<your-app>.vercel.app` (comma-separated, `https://` only, no trailing slash, no `*`).
3. Do **not** expose the raw Render URL to end users; add HSTS and a strict Content Security Policy (CSP) at Vercel (`headers` in deployment config) or reverse proxy before public launch.
4. **Known pre-launch proxy caveat (`THREAT_MODEL_2B.md` §3.6):** `get_client_ip(request)` currently reads socket `request.client.host` directly (it does not blindly trust `X-Forwarded-For`). Before public launch behind Vercel + Render, add explicit trusted-proxy IP extraction so per-IP auth rate limits (`login`: `30/15m`, `register`: `5/h`, `practice/check`: `60/m`) bucket real client IPs instead of shared proxy egress IPs.
5. **SSE note (Audit F-13):** When live execution is eventually enabled, verify your proxy disables buffering (`proxy_buffering off` / `X-Accel-Buffering: no`) and enforces per-IP/per-user concurrent stream caps on `/api/v1/execution/jobs/*/events`. Also verify serverless/edge proxy streaming timeouts on Vercel Hobby vs. direct streaming subdomain.

---

## 3. Secrets Management & Rotation

### Strict Rules

- **Zero committed `.env` files**, keys, certificates, or tokens in git. Only `.env.example` templates are committed.
- Enter production secrets exclusively in platform secret stores (Render Environment / Vercel Environment Variables / GitHub Actions Secrets).
- **Important `config.py` gotcha:** `SettingsConfigDict` sets `extra="ignore"`. Misspelled environment variable names are **silently ignored**. Always copy the exact keys below.

### Exact Required & Key Environment Variables (`apps/api/src/praxis_api/core/config.py`)

| Service | Exact Env Var | Common Mistake to Avoid | Production Value / Constraint |
|---|---|---|---|
| API (`apps/api`) | `PRAXIS_ENV` | ~~`PRAXIS_ENVIRONMENT`~~ | `production` |
| API (`apps/api`) | `DATABASE_URL` | ~~`PRAXIS_DATABASE_URL`~~ | `postgresql+psycopg://<user>:<pass>@<host>/<db>?sslmode=require` (scheme strictly validated) |
| API (`apps/api`) | `DATABASE_CONNECT_TIMEOUT_SECONDS` | — | `10` recommended on Neon Free (default `3`, range `1..30`) |
| API (`apps/api`) | `PRAXIS_COOKIE_SECURE` | — | `"true"` (required when `PRAXIS_ENV=production`) |
| API (`apps/api`) | `PRAXIS_CORS_ORIGINS` | ~~`PRAXIS_TRUSTED_ORIGINS`~~ | Exact comma-separated `https://` origin(s), e.g. `https://<app>.vercel.app` |
| API (`apps/api`) | `PRAXIS_EXECUTION_ENABLED` | — | `"false"` (keep disabled until hardened sandbox approved) |
| API (`apps/api`) | `PRAXIS_HARDENED_RUNTIME_CONFIRMED` | — | `"false"` (must remain `false` on plain Docker `runc`) |
| API (`apps/api`) | `PRAXIS_WORKER_TOKEN` | ~~`PRAXIS_WORKER_SHARED_TOKEN`~~ | Leave unset while execution is disabled (`503` fail-closed). If enabled: random `>=32` chars |
| API (`apps/api`) | `PRAXIS_ARGON2_MAX_CONCURRENT` | — | `2` on Render Free 512 MiB RAM (default `4` = up to `256 MiB` at `64 MiB`/hash) |
| API (`apps/api`) | `PRAXIS_LOG_LEVEL` | — | `INFO` |
| API (`apps/api`) | `PRAXIS_SESSION_TTL_HOURS` / `PRAXIS_SESSION_IDLE_HOURS` | — | Defaults `168` (7d) / `24` (24h); idle must be `<=` TTL |
| Web (`apps/web`) | `PRAXIS_API_INTERNAL_URL` | — | `https://<praxis-api>.onrender.com` (read at Next.js build/runtime for rewrites) |
| Worker *(future only)* | `PRAXIS_INTERNAL_API_URL`, `PRAXIS_WORKER_TOKEN`, `PRAXIS_SANDBOX_IMAGE`, `PRAXIS_WORKER_ID` | — | Dedicated isolated worker host only; zero DB credentials |

> **Generating secrets locally** (never paste output into chat, tickets, or git):
> ```bash
> python -c "import secrets; print(secrets.token_urlsafe(48))"
> ```

### Rotation Procedure: `PRAXIS_WORKER_TOKEN`

Because `/internal/v1/worker/*` (`internal_router.py`) checks a single active `settings.praxis_worker_token` via `hmac.compare_digest` (minimum 32 characters; fail-closed `503` if unset or shorter), rotation is a brief maintenance cutover:

1. **Generate** a new >= 32-char CSPRNG token (`secrets.token_urlsafe(48)`).
2. **Pause or drain** active worker polling (stop `coordinator.py` cleanly so no job claims happen mid-rotation). Wait at least `PRAXIS_EXEC_LEASE_SECONDS` (`20s` default) or verify no jobs are stuck in `running`.
3. **Update `PRAXIS_WORKER_TOKEN`** in the API host secret store (Render / Oracle) and trigger an API restart/redeploy. Confirm `/internal/v1/worker/claim` rejects the **old** token with `401`.
4. **Update `PRAXIS_WORKER_TOKEN`** in the isolated worker host secret store and restart the worker coordinator.
5. **Verify** a worker heartbeat/claim succeeds with `200`, revoke/delete the old token from any temporary notes or password-manager draft, and log the rotation timestamp (never the token value) in the ops log.

### Auth State Cleanup Job

`apps/api/scripts/cleanup_auth_state.py` purges expired/old-revoked sessions (`PRAXIS_REVOKED_SESSION_RETENTION_DAYS=30`) and stale rate-limit buckets (`24h` cutoff). Run it on a daily schedule (e.g., GitHub Actions cron with `DATABASE_URL` secret or host cron):

```bash
uv --directory apps/api run python scripts/cleanup_auth_state.py
```

### Database Password Rotation

1. Rotate the role password in Neon / Aiven (prefer creating a new role/password or scheduled maintenance window if the provider does not support dual active passwords).
2. Update `DATABASE_URL` in Render (keeping `postgresql+psycopg://` and `sslmode=require`).
3. Restart Render and confirm `GET /api/v1/health/ready` returns `200` with `"database":{"status":"connected"}`.
4. Confirm old credentials are rejected and remove the old password from all stores.

---

## 4. Database Backups & Recovery Drill

Free database tiers do not replace **external, operator-verified backups**. Always treat backups as untested until restored.

### Backup Strategy (Zero-Cost Baseline)

- **Logical dump (`pg_dump` custom format):** Run nightly via an external scheduled job (e.g., private GitHub Actions workflow using a read-only backup role or operator machine) against the direct non-pooled PostgreSQL 18 endpoint:
  ```bash
  pg_dump --format=custom --no-owner --no-privileges "$DIRECT_DATABASE_URL" > praxis-$(date -u +%Y%m%dT%H%M%SZ).dump
  ```
- **Encrypt before external storage:** Encrypt dumps with `age` or `gpg` before uploading to external free-tier storage (e.g., encrypted private artifact or Cloudflare R2 free tier). Never commit `.dump` files to git.
- **Neon branching (fast pre-migration rollback):** Before running any Alembic migration (`uv run alembic upgrade head`) against production, create a named Neon branch snapshot (e.g., `pre-mig-0006-YYYYMMDD`) so schema changes can be reverted quickly if needed.
- **Retention:** Keep daily dumps for 14 days and weekly dumps for 8 weeks (adjust to match institutional privacy/erasure policy once account deletion is live).

### Pre-Pilot Restore Verification Drill (Mandatory Checklist)

Run this drill **before** onboarding any real students and again after major schema migrations:

- [ ] Provision a clean, empty local or temporary PostgreSQL 18 instance (matching `postgres:18.7-alpine`).
- [ ] Download and decrypt the latest backup archive.
- [ ] Restore cleanly:
  ```bash
  pg_restore --no-owner --no-privileges --clean --if-exists --dbname="$RESTORE_DATABASE_URL" praxis-YYYYMMDDTHHMMSSZ.dump
  ```
- [ ] Verify Alembic head matches repository:
  ```bash
  DATABASE_URL="$RESTORE_DATABASE_URL" uv --directory apps/api run alembic current
  ```
- [ ] Verify core row counts and constraints (`users`, `topics`, `questions`, `question_attempts`, `user_topic_progress`).
- [ ] Verify immutability trigger on `question_attempts` still blocks `UPDATE` statements.
- [ ] Boot the API locally against the restored DB and verify `/api/v1/health/ready` returns `200`.
- [ ] Record RTO (actual elapsed restore minutes), RPO (age of dump), backup size, and operator sign-off date.
- [ ] Destroy the temporary decrypted dump file and temporary restore DB after verification.

---

## 5. Monitoring & Health Checks

### Built-In Health Endpoints (`apps/api/src/praxis_api/api/v1/health.py`)

| Endpoint | Behavior | Expected HTTP Codes | Use Case |
|---|---|---|---|
| `GET /api/v1/health` | Service liveness metadata + non-fatal DB connectivity probe (`status: "ok" \| "degraded"`) | Always `200` | Diagnostics / dashboard status badge |
| `GET /api/v1/health/ready` | Readiness gate probing PostgreSQL (`SELECT` connectivity check) | `200` when `connected`; **`503`** otherwise | **Render `healthCheckPath`**, CI boot wait, uptime monitors |

Sample response payload:
```json
{
  "status": "ok",
  "service": "praxis-api",
  "version": "0.1.0",
  "environment": "production",
  "database": { "status": "connected" }
}
```

### UptimeRobot Free Monitor Strategy

- Create an HTTP(S) monitor targeting `https://<your-render-service>.onrender.com/api/v1/health/ready` (keyword `"connected"`).
- **Render Free sleep trade-off:**
  - A **5-minute** ping interval keeps Render Free awake during active hours — note Render Free provides **750 instance-hours/month** (~31.25 days for one service). Be mindful that constant pinging will also prevent Neon Free from auto-sleeping and consumes Neon compute-hour quota!
  - Better zero-cost compromise for a demo/MVP: ping every **15–30 minutes** (or accept cold starts and monitor only `/api/v1/health` / frontend uptime continuously during non-pilot weeks), switching to a 24/7 host (Oracle Always Free ARM) before running scheduled classroom sessions.
- Configure email alerts on **2 consecutive failures** (avoids false alarms during a single 1–2s Neon wake-up).

### Structured JSON Logging & Request Correlation

- `apps/api/src/praxis_api/core/logging.py` emits **single-line JSON** logs on `stdout` (`timestamp`, `level`, `logger`, `message`, optional `request_id`, optional `exception`).
- Middleware in `apps/api/src/praxis_api/main.py` validates incoming `X-Request-ID` (`^[A-Za-z0-9._-]{1,128}$`) or generates a UUIDv4, sets `request.state.request_id`, and echoes `X-Request-ID` on every response.
- **Privacy rule:** Never log `Authorization`, `Cookie`, `Set-Cookie`, `X-CSRF-Token`, request bodies, passwords, or raw student code/emails.
- **Incident triage:** Ask the user for the response's `X-Request-ID` (or capture it from browser DevTools) and filter Render Logs for that exact ID.

---

## 6. CI/CD Pipeline Checklist

### Existing Automated CI Gates (`.github/workflows/ci.yml`)

Runs automatically on `push` and `pull_request` to `main`:

- **Job `backend` (PostgreSQL `18.7-alpine`, Python `3.14.10`):**
  - `uv sync --frozen --dev`
  - `uv run ruff check src tests scripts alembic`
  - `uv run ruff format --check src tests scripts alembic`
  - `uv run mypy` (strict mode)
  - `uv run python scripts/curriculum_validate.py`
  - `uv run alembic upgrade head` → `downgrade base` → `upgrade head`
  - `uv run pytest` (unit + real PostgreSQL 18 integration tests)
- **Job `contracts-and-web` (Node `26.15.1`, PostgreSQL `18.7-alpine`, Python `3.14.10`):**
  - `npm ci`
  - `npm run contracts:check` (OpenAPI & TypeScript drift gate)
  - `npm --workspace @praxis/contracts run typecheck`
  - `npm run format:check`
  - `npm run test:sim`
  - `npm run lint:web`
  - `npm run typecheck:web`
  - `npm run build:web`
  - Migrate + `seed_demo.py` + `curriculum_import.py`, boot FastAPI, wait for `/api/v1/health/ready`, run `npm run test:e2e` (Playwright Chromium)

### Additional Required Pre-Deploy Gates (Manual / Release Checklist)

Before tagging or triggering a manual production deploy (`autoDeploy: false` in `infra/render.yaml`):

- [ ] Both `backend` and `contracts-and-web` CI jobs are **green** on the exact release commit.
- [ ] **Worker F-06 & sandbox suite** passes locally/in dedicated Docker runner (`apps/worker`: `uv run pytest -v`, including all 6 real-Docker F-06 forged-envelope tests — even while execution remains disabled in production).
- [ ] **Zero uncommitted secrets / `.env` files** confirmed via `git status` and diff review.
- [ ] **Production Python runtime verified:** Confirm Render supports Python `3.14.x` natively or switch `infra/render.yaml` to a pinned `python:3.14-slim` Dockerfile.
- [ ] **Neon backup snapshot created** before running `uv run alembic upgrade head` against production (Render Free does **not** support `preDeployCommand`).
- [ ] **Demo/synthetic content only:** Confirm no restricted UPES handbook material is included in any import pack or migration.
- [ ] **Post-deploy smoke check:**
  - `curl -sf https://<praxis-api>.onrender.com/api/v1/health/ready` returns `200` with `"database":{"status":"connected"}`.
  - Confirm `POST /api/v1/execution/jobs` (when called by an authenticated test session with valid CSRF token) fails closed with **`503`** while `PRAXIS_EXECUTION_ENABLED="false"`.
  - Confirm `POST /internal/v1/worker/claim` returns `503` (token unset) or `401` (wrong token) and is **404/unrouted** via the Vercel frontend origin.
  - Register/login smoke test on `https://<app>.vercel.app` confirms `Set-Cookie` carries `__Host-praxis_session; HttpOnly; Path=/; SameSite=Lax; Secure` (no `Domain`).

---

## 7. Public Code-Execution Security Status & Decision Matrix

> **Hard Policy:** Plain Docker (`runc`) is **explicitly BLOCKED** for public multi-tenant student code execution. `config.py` fails closed at startup if `PRAXIS_ENV=production` and `PRAXIS_EXECUTION_ENABLED=true` while `PRAXIS_HARDENED_RUNTIME_CONFIRMED=false`.

Plain Docker `runc` shares the host Linux kernel across containers and lacks AppArmor/SELinux enforcement and hard xfs `pquota` disk quotas on Docker Desktop WSL2 (see `docs/security/MILESTONE_4A_SECURITY_AUDIT.md`). It is strictly limited to local developer sandboxing.

### Decision Matrix for Public Execution

| Option | Isolation Boundary | Zero-Cost Viability | Server Grading Trust (`submit_tests`)? | Operational Complexity | Best Fit |
|---|---|---|---|---|---|
| **Keep Disabled *(Current Baseline)*** | N/A — zero arbitrary code executed | ₹0 | N/A (MCQ/theory practice unaffected) | None | **Immediate zero-card MVP / demo** |
| **Modal Starter (gVisor)** | User-space kernel syscall interception (gVisor) | ~$30/mo recurring free credit *(verify card/billing cap before enabling)* | **Yes** (isolated remote execution; compare `expected_output` strictly outside sandbox) | Low (no VM/OS patching; fits coordinator contract cleanly) | **Best free cloud Python sandbox** |
| **Oracle Always Free ARM + gVisor (`runsc`)** | User-space kernel (`runsc`) on a **dedicated, isolated VM** | ₹0 ongoing *(requires card check + ARM capacity)* | **Yes** (strictly isolated from API/DB) | High (OS hardening, egress firewall, image pinning, disk quotas, patch cadence) | **Best long-term zero-cost self-hosted target** |
| **Pyodide (WASM in browser Web Worker)** | Client-side WASM sandbox (user CPU) | ₹0 unlimited, zero cold start | **NO — never trust client outputs for grading** | Low-Medium (~10 MB WASM download; no native Linux/C++) | **Optional ungraded interactive playground ONLY** |

### Exact Criteria Before Flipping `PRAXIS_HARDENED_RUNTIME_CONFIRMED=true`

**ALL** of the following must be completed, documented, and signed off by the owner before setting `PRAXIS_HARDENED_RUNTIME_CONFIRMED="true"` and `PRAXIS_EXECUTION_ENABLED="true"` in production:

1. **Dedicated isolated runtime host/platform:** Coordinator and sandbox run on a disposable, network-isolated Linux VM or managed hardened runtime (never colocated with FastAPI, PostgreSQL, session secrets, or LLM keys — Audit F-09).
2. **Hardened isolation verified:** `gVisor (runsc)`, `Firecracker`, or `Kata Containers` active and confirmed via automated probe (not plain `runc`).
3. **Hard resource & disk quotas:** CPU, memory, swap, PID, `nofile`, `core`, `fsize`, wall-clock watchdog, **and** hard per-job ephemeral disk/volume quota enforced at the VM/runtime layer.
4. **Defense-in-depth runtime hardening:** Custom minimal seccomp profile, AppArmor/SELinux enforcement (on self-hosted Linux), strict egress firewall allowing **only** `/internal/v1/worker/*`, and sandbox images pinned by immutable `@sha256:` digest.
5. **Channel & grading separation intact:** F-06 raw stdout/stderr separation verified on the target runtime (`6/6` adversarial tests passing); `submit_tests` compares against `expected_output` strictly outside the sandbox using raw stdout/stderr and authoritative OS exit status — **never** visualization trace JSON.
6. **Frontend & multi-worker guards complete:** Plain-text/ANSI/BiDi escaping (Audit F-12) and proxy/shared multi-worker SSE connection limits (Audit F-13) live and verified.
7. **Token & TLS hardening:** `PRAXIS_WORKER_TOKEN` >= 32 CSPRNG chars rotated and stored cleanly; HTTPS enforced between worker and API.
8. **Independent external security review & pen-test sign-off** recorded in `docs/security/`.

---

## 8. Auth Pre-Launch Checklist (from `docs/security/THREAT_MODEL_2B.md`)

Milestone 2B intentionally deferred the following items for local development. **All items below are mandatory before opening PRAXIS to public students or a university pilot:**

- [ ] **Email verification flow:** Provision a free-tier transactional email provider (e.g., Resend Free) and require verified email addresses (SPF/DKIM/DMARC configured if using a custom domain).
- [ ] **Password reset / recovery flow:** Time-limited, single-use, hashed recovery tokens delivered solely via verified email; revoke all existing sessions on successful reset.
- [ ] **Revisit registration `409 Conflict` enumeration trade-off:** Once email verification is live, switch duplicate-email registration to a neutral response (e.g., "check your inbox if eligible") to close the email-enumeration oracle documented in `THREAT_MODEL_2B.md` T9.
- [ ] **Self-serve account deletion & data export:** Implement user-initiated export and erasure flows aligned with GDPR / India DPDP Act requirements (`ON DELETE CASCADE` FKs from `users` are already in place; document any anonymized institutional retention policy).
- [ ] **Trusted proxy `X-Forwarded-For` handling:** Configure explicit trusted proxy IP extraction for Vercel/Render so per-IP rate limits target real client IPs without spoofing.
- [ ] **Production CSP & HSTS headers:** Enable strict Content Security Policy and `Strict-Transport-Security` at the edge/proxy layer.
- [ ] **Automated maintenance schedule:** Verify `apps/api/scripts/cleanup_auth_state.py` and encrypted external `pg_dump` backups run on schedule with alerting on failure.
- [ ] **Independent security review:** Complete pre-launch review covering auth, session cookies, CSRF, tenant/student isolation, and production headers.

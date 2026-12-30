# KIKIZA — Milestone 4A Code-Level Security Audit

> **Audit date:** 2026-12-24
> **Scope:** Independent adversarial code-level audit of Milestone 4A (`apps/worker/`, `apps/api/src/kikiza_api/modules/execution/`, `apps/api/alembic/versions/0004_kikiza_live.py`, `apps/api/src/kikiza_api/core/config.py`, `apps/api/src/kikiza_api/main.py`, `infra/docker/docker-compose.yml`, and `apps/web/next.config.ts`)
> **Public execution status:** **DISABLED** (`KIKIZA_EXECUTION_ENABLED=false`; blocked in `production` unless `KIKIZA_HARDENED_RUNTIME_CONFIRMED=true`).
> **Audit posture:** Plain Docker (`runc`) is **local development only**. This audit does **not** certify Milestone 4A as production-ready for multi-tenant public arbitrary-code execution.

---

## 1. Executive Summary

Line-by-line inspection uncovered **14 concrete findings** (**0 Critical**, **6 High**, **4 Medium**, **2 Low**, **2 Informational**). All fixable code-level defects discovered during this audit — including **F-06** (stdout/stderr JSON envelope spoofing) — were remediated in place and covered by new regression tests across `apps/api` (`55/55` passed) and `apps/worker` (`22/22` passed, including `6/6` real-Docker F-06 forged-envelope adversarial tests). Architectural boundaries that cannot be solved inside plain Docker `runc` or an in-process Python tracer are explicitly separated below as **production-only requirements**.

---

## 2. Verified Environment & Runtime Controls

Commands executed directly against the local Docker Desktop (WSL2) engine:

```text
docker info --format 'SecurityOptions={{.SecurityOptions}} CgroupVersion={{.CgroupVersion}} Runtime={{.DefaultRuntime}}'
SecurityOptions=[name=seccomp,profile=builtin name=cgroupns] CgroupVersion=2 Runtime=runc
```

| Control | Status | Verification Evidence |
|---|---|---|
| Non-root UID/GID (`65532:65532`) | **Verified** | `Dockerfile.sandbox-python` + `--user 65532:65532`; `test_sandbox_isolation_uid_rofs_no_network_no_socket_no_secrets` asserts `UID: 65532` |
| Read-only root filesystem | **Verified** | `--read-only`; test verifies write to `/sandbox/evil.txt` fails with `OSError` |
| Writable filesystem surface | **Verified** | `mode="run"`: sole writable mount is `--tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m`. `mode="trace"`: adds one ephemeral labeled Docker-managed volume at `/kikiza-trace` (`65532:65532`, `0700`; **no host bind mount**), removed unconditionally in `finally:` and by the orphan reaper |
| Network isolation | **Verified** | `--network=none`; test verifies outbound TCP to `1.1.1.1:53` fails with `OSError` |
| IPC namespace isolation | **Verified (Added)** | `--ipc=none` added in `build_sandbox_docker_cmd()` and asserted by unit test |
| Dropped capabilities & no-new-privileges | **Verified** | `--cap-drop=ALL`, `--security-opt=no-new-privileges` |
| Seccomp | **Builtin default only** | `name=seccomp,profile=builtin` confirmed via `docker info`; no custom profile yet |
| AppArmor / SELinux | **NOT active (Dev host)** | Absent from `docker info` `SecurityOptions` on Docker Desktop WSL2 |
| CPU / memory / swap / PID / FD / core / fsize | **Verified** | `--cpus 1.00`, `--memory 128m`, `--memory-swap 128m`, `--pids-limit 32`, `--ulimit nofile=64:64`, `--ulimit core=0:0`, `--ulimit fsize=16777216:16777216` |
| Wall-clock timeout & cleanup | **Verified** | Daemon-thread stdin writer + external watchdog kills/removes container and ephemeral trace volume; `kikiza.managed=true` orphan reaper removes leftover containers and dangling trace volumes |
| Stdout/metadata channel separation (F-06) | **Verified** | ZERO JSON envelope on container FD 1/FD 2; raw stdout/stderr pipes never JSON-parsed; authoritative status/exit/truncation/OOM/timeout/duration computed strictly outside container by coordinator |
| Zero host mounts / Docker socket / secrets | **Verified** | `HAS_SOCK: False`, `POSTGRES_PASSWORD`/`KIKIZA_WORKER_TOKEN` absent from sandbox env |
| Next.js proxy boundary | **Verified** | `apps/web/next.config.ts` rewrites `/api/v1/:path*` only; `/internal/v1/worker/*` is never proxied |

---

## 3. Detailed Findings

### F-01 — Hostile `@property def __traceback__` Execution in Tracer
- **Severity:** **High**
- **Location:** `apps/worker/sandbox/tracer.py` (`ExecutionTracer.run_source`, exception handler)
- **Attack scenario:** Student raises an `Exception` subclass defining `@property def __traceback__` (or overriding `__getattribute__`). Direct `exc.__traceback__` executes student code inside the tracer's exception handler after user code has finished.
- **Existing mitigation:** Exception message already used `BaseException.args.__get__`.
- **Remediation:** Replaced direct attribute access with `BaseException.__traceback__.__get__(exc, BaseException)` and exact `type(tb) is types.TracebackType` check. Also hardened `types.FunctionType` name reads to `types.FunctionType.__dict__["__name__"].__get__(value, types.FunctionType)`.
- **Status:** **Fixed & tested** (`test_hostile_metaclass_traceback_subclasses_and_exc_args` in `apps/worker/tests/test_tracer.py`).

### F-02 — Trace Byte-Budget Underestimation Enables Oversized Traces
- **Severity:** **High**
- **Location:** `apps/worker/sandbox/tracer.py` (`ExecutionTracer._record`)
- **Attack scenario:** Fixed heuristic `128 + len(frames) * 96 + len(heap) * 160` vastly undercounted nested containers and 120-character strings, allowing actual JSON trace output to exceed `max_trace_bytes` (`512 KiB`) and overflow coordinator stream framing instead of cleanly returning `trace_truncated`.
- **Existing mitigation:** Coordinator `MAX_RAW_STREAM_BYTES = 700 * 1024` and API size check prevented unbounded memory usage.
- **Remediation:** Measured exact serialized UTF-8 JSON size per step (`json.dumps(step, separators=(",", ":"), allow_nan=False)`) before appending; terminates cleanly with `trace_truncated` when exceeded.
- **Status:** **Fixed & tested** (`test_deep_nesting_huge_int_control_chars_and_byte_budget` in `apps/worker/tests/test_tracer.py`).

### F-03 — SSE Missed-Wakeup Race & 50-Row Pagination Stall
- **Severity:** **High**
- **Location:** `apps/api/src/kikiza_api/modules/execution/router.py` (`stream_execution_job_events`)
- **Attack scenario / failure mode:** `wakeup.clear()` ran *after* reading `execution_job_events` from PostgreSQL. An event committed and notified between the DB read and `wakeup.clear()` had its wakeup silently cleared, stalling delivery until the 15-second heartbeat timeout. Separately, receiving a full 50-row page still slept for a wakeup even when more durable rows were already persisted.
- **Existing mitigation:** Durable PostgreSQL history prevented permanent event loss.
- **Remediation:** Moved `wakeup.clear()` *before* the DB query each loop iteration and added `if len(rows) == 50: continue` to drain queued pages immediately.
- **Status:** **Fixed & tested** (`test_sse_live_wakeup_and_per_user_stream_cap` in `apps/api/tests/test_execution_4a_pg.py`).

### F-04 — Concurrency Races in Cancel, Completion & Stale-Lease Expiry
- **Severity:** **High**
- **Location:** `apps/api/src/kikiza_api/modules/execution/repository.py` (`cancel_user_job`, `complete_job_with_result`, `claim_next_queued_job`)
- **Attack scenario / failure mode:**
  - `cancel_user_job` and `complete_job_with_result` read job rows without `FOR UPDATE`, allowing a concurrent cancel to emit a post-terminal `status` event or a late worker result to retain `error_summary_json` on a cancelled job.
  - `claim_next_queued_job` selected `stale_exhausted` rows without `FOR UPDATE SKIP LOCKED`, allowing two workers to emit duplicate `terminal` events and leave `lease_expires_at` populated.
- **Existing mitigation:** Lease token matching prevented arbitrary overwrites; `status = 'running'` filtered most stale updates.
- **Remediation:** Added `with_for_update()` to `cancel_user_job` (re-checking `cancel_requested` and `TERMINAL_JOB_STATUSES` under lock) and `complete_job_with_result` (clearing `error_summary_json` and `trace_json` when `cancelled`). Added `with_for_update(skip_locked=True)` to `stale_exhausted` and cleared `lease_expires_at = None`.
- **Status:** **Fixed & tested** (`test_audit_regressions_cancel_lease_malformed_nul_and_sse_edges` in `apps/api/tests/test_execution_4a_pg.py`).

### F-05 — NUL (`\x00`), Non-Finite Float & Unbounded `error_summary` DoS Against PostgreSQL
- **Severity:** **High**
- **Location:** `apps/api/src/kikiza_api/modules/execution/service.py`, `apps/worker/sandbox/tracer.py`, `apps/worker/sandbox/runner.py`
- **Attack scenario:**
  - Student code printing `"\x00"` caused PostgreSQL `TEXT`/`JSONB` inserts to fail with HTTP 500 during worker result submission.
  - A compromised worker or spoofed sandbox payload could submit a multi-megabyte `error_summary` dict, deeply nested JSON, or `NaN`/`Infinity` values (rejected by PostgreSQL `JSONB`).
- **Existing mitigation:** `stdout`/`stderr` were UTF-8 byte-clipped and `trace` had a size check.
- **Remediation:** Added recursive `\x00` stripping, `MAX_JSON_DEPTH = 24` nesting validation, `MAX_ERROR_SUMMARY_BYTES = 4096` byte cap, and `json.dumps(..., allow_nan=False)` across `service.py`, `runner.py`, and `tracer.py`.
- **Status:** **Fixed & tested** (`test_audit_regressions_cancel_lease_malformed_nul_and_sse_edges`, `test_sandbox_strips_nul_bytes_and_handles_ansi_control_chars`, `test_deep_nesting_huge_int_control_chars_and_byte_budget`).

### F-06 — In-Process Student Code Could Spoof `runner.py` FD 1 JSON Envelope (**RESOLVED**)
- **Severity:** **High** *(Resolved for execution metadata, stdout, stderr, status, truncation, resource limits, and control messages)*
- **Location:** `apps/worker/sandbox/runner.py`, `apps/worker/coordinator/coordinator.py`, `apps/worker/sandbox/Dockerfile.sandbox-python`
- **Original attack scenario:** Previously, `runner.py` emitted a JSON envelope on container FD 1 (`stdout`). Hostile in-process student code could invoke `os.write(1, forged_json)` + `os._exit(0)` to forge `status`, `stdout`, `stderr`, `stdout_truncated`, `stderr_truncated`, `duration_ms`, `trace`, or `error_summary`.
- **Remediation implemented (zero magic strings, zero delimiters, zero extra host mounts, zero extra capabilities, zero secrets):**
  1. **Eliminated all JSON envelopes from container FD 1 and FD 2.** Container stdout is 100% raw untrusted student stdout; container stderr is 100% raw untrusted student stderr. The coordinator **never** parses stdout or stderr as JSON.
  2. **Closed raw OS FD 0** to `/dev/null` in `runner.py` immediately after reading the job payload, supplying only `stdin_text` on `sys.stdin = io.StringIO(...)`.
  3. **Authoritative metadata computed strictly outside the container** by `coordinator.py`: `status` (`succeeded` for exit `0`, `memory_limit_exceeded` for exit `137`, `failed` for any other exit code, `timed_out` for watchdog expiry, `output_truncated` for pipe byte overflow), `stdout`, `stderr`, `stdout_truncated`, `stderr_truncated`, and `duration_ms`.
  4. **Separate ephemeral Docker-managed volume for `mode="trace"` only** (`/kikiza-trace`, pre-created `65532:65532 0700` in image; zero host bind mount; **not attached at all in `mode="run"`**). Read after clean non-killed container exit via in-memory `docker cp` tar stream (`MAX_TRACE_TAR_BYTES`, never extracted to disk), rejecting symlinks/hardlinks/FIFOs/devices (`member.isreg()`) and oversized files, stripping `\x00`, enforcing `allow_nan=False` and depth `<= 24`, and **unconditionally overwriting `trace["status"]` with the coordinator's authoritative OS/watchdog status**.
  5. **Residual scope disclosure (non-exploitable for status/output/grading):** In `mode="trace"`, student Python code still executes in-process with PEP 669 `sys.monitoring` — a student who intentionally edits `/kikiza-trace/trace.json` can lie about *their own visualization steps only*, never about `status`, `stdout`, `stderr`, `duration_ms`, truncation, resource limits, coordinator control messages, or other students' jobs. Graded `submit_tests` (Milestone 5A) will use raw `stdout`/`stderr` and authoritative exit status only, never visualization trace steps.
- **Volume/disk note:** Docker named volumes are not inherently quota-capped on Docker Desktop without xfs `pquota`; `--ulimit fsize=16777216:16777216`, `--ulimit nofile=64:64`, the 2.5s wall-clock watchdog, unconditional `docker volume rm -f` in `finally:`, and periodic reaping of `label=kikiza.managed=true` volumes bound exposure in local dev. Production must enforce hard per-job volume/ephemeral-disk quotas at the VM/runtime layer.
- **Status:** **Fixed & verified by 6 real-Docker adversarial tests** (`test_f06_forge_succeeded_status_on_nonzero_exit`, `test_f06_forge_failed_status_on_zero_exit`, `test_f06_forge_trace_events_via_stdout`, `test_f06_forge_truncation_and_resource_limit_outcomes`, `test_f06_trace_volume_cannot_forge_status_or_stdout`, `test_f06_trace_volume_symlink_rejected`).

### F-07 — `runner.py` Stdin Truncation, Weak Field Typing & Unclamped Lower Limits
- **Severity:** **Medium**
- **Location:** `apps/worker/sandbox/runner.py`
- **Attack scenario:** Valid 32 KiB source + 16 KiB stdin with JSON escaping (`\u0000` -> 6 bytes each) exceeded `sys.stdin.read(128 * 1024)` and failed as `ProtocolError`. Negative `max_steps`/`max_trace_bytes`/`max_wall_seconds` were not clamped from below, and non-string fields were coerced via `str(...)`.
- **Remediation:** Raised stdin read cap to `320 * 1024` bytes, enforced strict `type(...) is str` and `isinstance(req, dict)` checks, and clamped lower+upper bounds on all three tracer limits. Also caught `(RecursionError, MemoryError)` during `compile()` in `tracer.py`.
- **Status:** **Fixed & tested** (`test_nested_compile_overflow_returns_failed_not_crash` + strict sandbox suite).

### F-08 — Coordinator Pipe Deadlock, Missing `--ipc=none` / Ulimits & Label Validation
- **Severity:** **Medium**
- **Location:** `apps/worker/coordinator/coordinator.py`
- **Attack scenario:**
  - Writing `payload_bytes` (> 64 KiB Linux pipe buffer) synchronously to `proc.stdin` before starting the watchdog loop could block indefinitely if a container refused to read stdin.
  - Missing `--ipc=none`, `--ulimit core=0:0`, and `--ulimit fsize=16777216:16777216`.
  - Unvalidated `job_id` passed straight into `--label kikiza.job_id=...`.
- **Remediation:** Moved `proc.stdin.write()` to a daemon thread, added `--ipc=none`, `--ulimit core=0:0`, `--ulimit fsize=16777216:16777216`, validated `job_id` against `^[A-Za-z0-9._-]{1,64}$`, and resolved Docker binary via `shutil.which("docker")`.
- **Status:** **Fixed & tested** (`test_build_sandbox_cmd_hardening_and_label_sanitization`, `test_docker_unavailable_fails_closed`, live Docker suite).

### F-09 — Coordinator Container Runs as `root` with `/var/run/docker.sock` (Host-Root Equivalence)
- **Severity:** **Medium (Local Dev Design — Production Hardening Required)**
- **Location:** `apps/worker/coordinator/Dockerfile.coordinator`, `infra/docker/docker-compose.yml`
- **Attack scenario:** A compromised coordinator holding `/var/run/docker.sock` (typically `root:docker`) effectively has full root access on the Docker host — it can launch `--privileged` containers mounting `/`, inspect host secrets/volumes (including PostgreSQL if colocated), and alter running services.
- **Existing mitigation:** Only the coordinator mounts `/var/run/docker.sock` (never FastAPI, never student sandboxes). Coordinator holds zero DB credentials, zero session secrets, and zero LLM keys.
- **Required production remediation:** Place the coordinator on a **dedicated, disposable Linux worker host/VM** isolated from the API and PostgreSQL network, pin sandbox images by immutable `@sha256:` digest, replace plain Docker `runc` with **gVisor (`runsc`), Firecracker, or Kata Containers**, apply a custom minimal seccomp profile (and AppArmor/SELinux on Linux), and enforce strict egress firewalling so only `/internal/v1/worker/*` is reachable.
- **Status:** **Documented (production gate; mandatory before public execution).**

### F-10 — Missing `Cache-Control: no-store` on Execution & Worker APIs
- **Severity:** **Medium**
- **Location:** `apps/api/src/kikiza_api/main.py`
- **Attack scenario:** Shared proxies or browsers could cache `/api/v1/execution/jobs/{id}` responses containing student source code, stdout/stderr, and execution traces.
- **Remediation:** Extended `Cache-Control: no-store` middleware to `/api/v1/execution/` and `/internal/v1/worker/` when no explicit `Cache-Control` header is already set (preserving SSE's `no-cache, no-transform`).
- **Status:** **Fixed & tested** (`test_audit_regressions_cancel_lease_malformed_nul_and_sse_edges`).

### F-11 — `Last-Event-ID` `BIGINT` Overflow, Non-Existent `topic_id` & Enqueue TOCTOU
- **Severity:** **Low**
- **Location:** `apps/api/src/kikiza_api/modules/execution/router.py`, `apps/api/src/kikiza_api/modules/execution/service.py`, `apps/api/src/kikiza_api/modules/execution/repository.py`
- **Attack scenario:**
  - `Last-Event-ID` exceeding `INT64_MAX` caused PostgreSQL `BIGINT` `DataError` (HTTP 500).
  - Unknown `topic_id` triggered a PostgreSQL FK `IntegrityError` (HTTP 500).
  - Two simultaneous `POST /api/v1/execution/jobs` requests could race past `count_active_jobs_for_user` (`max_active_per_user`).
- **Remediation:** Clamped `_parse_last_event_id` to `0 <= val <= 9_223_372_036_854_775_807`, added `topic_exists` check returning HTTP `404`, and added per-user `pg_advisory_xact_lock` inside `enqueue_student_job`.
- **Status:** **Fixed & tested** (`test_audit_regressions_cancel_lease_malformed_nul_and_sse_edges`).

### F-12 — ANSI / Terminal Control Sequences in Raw `stdout`/`stderr`
- **Severity:** **Low**
- **Location:** `apps/worker/sandbox/runner.py`, `apps/api/src/kikiza_api/modules/execution/service.py`
- **Attack scenario:** Student code emits ANSI escape sequences (e.g., `\x1b[31m`, cursor jumps, OSC hyperlinks) or bidirectional Unicode overrides intended to spoof terminal or browser log viewers.
- **Existing mitigation:** NUL bytes (`\x00`) are stripped everywhere; API returns raw UTF-8 strings as JSON (`Content-Type: application/json`, `X-Content-Type-Options: nosniff`). **Does NOT create any cross-user data exposure or execution-control vulnerability** because output is strictly scoped to the owning student and never interpreted by the API or coordinator.
- **Mandatory Milestone 4B frontend requirements:**
  1. Render `stdout`, `stderr`, `error_summary`, and all `trace` strings strictly as React text nodes inside `<pre>`/`<code>` (never `dangerouslySetInnerHTML`, never raw HTML/Markdown rendering).
  2. Strip or visibly escape non-printable control characters (C0 controls except `\n`/`\t`, `\x7f`, C1 controls, ANSI CSI/OSC escape sequences `\x1b\[[0-?]*[ -/]*[@-~]` / `\x1b\][^\x07]*(\x07|\x1b\\)`, and Unicode BiDi override characters U+202A–U+202E, U+2066–U+2069).
  3. Add unit tests verifying hostile ANSI/HTML/script/BiDi strings render inertly as literal text.
  4. Never auto-link URLs emitted inside untrusted program output.
- **Status:** **Partially mitigated (`\x00` stripped); Milestone 4B UI sanitization contract documented.**

### F-13 — In-Memory Per-User SSE Stream Counter Is Single-Process Only
- **Severity:** **Informational**
- **Location:** `apps/api/src/kikiza_api/modules/execution/events.py`
- **Current security impact:** `_user_stream_counts` caps concurrent SSE streams per FastAPI worker process (`kikiza_exec_max_sse_per_user=4`). **Does NOT create any cross-user data exposure or execution-control vulnerability** — every SSE endpoint independently enforces authenticated ownership (`404` for other students) and `try/finally` slot release.
- **Production multi-worker enforcement plan:**
  1. Configure reverse-proxy per-IP/per-user concurrent connection limits (e.g., Nginx `limit_conn` / Envoy / Cloudflare rate rules) on `/api/v1/execution/jobs/*/events`.
  2. If strict global per-user caps across `N` API workers are required before introducing Redis, track active SSE leases in a small PostgreSQL `execution_sse_leases` table with short TTL/heartbeat expiry (cleaned up on disconnect/sweep); migrate to Redis only if DB heartbeat load becomes justified under classroom burst testing (per `AGENTS.md`).
  3. Keep `proxy_buffering off` and bounded `kikiza_exec_sse_max_seconds` so abandoned streams cannot pin worker sockets indefinitely.
- **Status:** **Documented (no cross-user or control-plane risk today).**

### F-14 — Unused `mark_stale_job_unavailable` Helper & Schema-Reserved `submit_tests`
- **Severity:** **Informational**
- **Location:** `apps/api/src/kikiza_api/modules/execution/repository.py`, `apps/api/src/kikiza_api/modules/execution/schemas.py`
- **Verification note:** `CreateExecutionJobRequest.mode` accepts only `Literal["run", "trace"]`. `CodingTestCase` (`expected_output`, `hint_on_fail`) is **never queried** by the execution module today, and `WorkerJobPayload` omits `expected_output` and `user_id` completely. `submit_tests` server-side grading remains reserved for Milestone 5A. `mark_stale_job_unavailable` is unused and safe to prune in future cleanup.
- **Status:** **Verified safe.**

---

## 4. Hidden-Test Confidentiality Verification

| Surface | Contains `expected_output` / hidden assertions? | Verified In |
|---|---|---|
| `WorkerJobPayload` (`schemas.py`) | **NO** (`job_id, lease_token, language, mode, source_code, stdin_text, limits` only) | Code read + `test_worker_auth_fail_closed_sse_replay_and_student_isolation` |
| Sandbox stdin (`coordinator.py` / `runner.py`) | **NO** (`mode, source_code, stdin_text, limits` only) | Code read |
| Student API responses (`ExecutionJobDetail`) | **NO** | Code read + OpenAPI contract |
| SSE events (`execution_job_events` / `pg_notify`) | **NO** (`{job_id, event_id}` wakeup; status metadata only, zero source code or lease tokens) | Code read + `test_worker_auth_fail_closed_sse_replay_and_student_isolation` |
| Browser contracts (`packages/contracts/src/schema.d.ts`) | **NO** | Generated from FastAPI OpenAPI |

---

## 5. Verification Results Executed After Remediations

| Suite | Result | Notes |
|---|---|---|
| `docker build kikiza-sandbox-python:dev` | **PASSED** | Rebuilt with F-06 raw-stream `runner.py` & `/kikiza-trace` (`65532:65532`, `0700`) |
| `uv run ruff format --check` & `uv run ruff check` | **PASSED** | `78 files already formatted`, `All checks passed!` |
| `uv run mypy` | **PASSED** | `Success: no issues found in 50 source files` |
| `npm run contracts:check` | **PASSED** | `OK: OpenAPI schema and generated TypeScript types are in sync.` |
| `apps/api` `uv run pytest -v` (PG 18 `kikiza_test`) | **`55 passed in 40.55s`** | Includes all audit regression tests (stale lease, repeated cancel, cancel-while-running, malformed/oversized/deep trace, NUL stripping, `Last-Event-ID`, `topic_id` `404`, `no-store`, live SSE wakeup, stream cap `429`, live Docker coordinator→API→SSE) |
| `apps/worker` `uv run pytest -v` | **`22 passed in 44.59s`** | `8/8` tracer tests + `8/8` real-Docker sandbox isolation/DoS tests + **`6/6` F-06 real-Docker forged-envelope tests** (0 leftover containers, 0 leftover volumes) |

---

## 6. Separation: Verified Protections vs. Production Requirements

- **Verified today (local dev):** Non-root `65532`, RO rootfs, `noexec/nosuid/nodev` 16 MiB `/tmp`, `--network=none`, `--ipc=none`, `--cap-drop=ALL`, `no-new-privileges`, default seccomp, CPU/memory/swap/PID/nofile/core/fsize limits, daemon-thread stdin + wall-clock watchdog, raw stdout/stderr separation with zero JSON envelopes (**F-06 resolved**), container + ephemeral trace-volume cleanup + orphan reaper, fail-closed on missing worker/Docker, constant-time bearer auth on internal worker route, durable SSE replay + race-safe wakeups, locked cancel/complete/stale-lease transitions, strict JSON/NUL/depth/size bounds, and hidden-test exclusion from all worker/student surfaces.
- **Assumptions / NOT yet guaranteed:** Plain Docker `runc` shares the Linux kernel across containers; AppArmor/SELinux is absent on Docker Desktop WSL2; Docker named volumes lack xfs `pquota` on Docker Desktop; in `mode="trace"`, student code runs in-process with `sys.monitoring` and can only tamper with *its own* visualization trace steps (never `status`, `stdout`, `stderr`, `duration_ms`, truncation, resource limits, or grading).
- **Mandatory before enabling public execution:**
  1. Dedicated, network-isolated disposable Linux execution host/VM (no shared DB/API secrets or Docker socket on API hosts).
  2. Hardened sandbox runtime evaluation & selection (**gVisor `runsc`, Firecracker, or Kata Containers**) plus hard per-job ephemeral disk quotas.
  3. Custom seccomp profile + AppArmor/SELinux enforcement + `@sha256:` pinned images.
  4. Milestone 5A `submit_tests` must compare against `expected_output` strictly outside the sandbox using raw `stdout`/`stderr` and authoritative exit status — never visualization trace steps.
  5. Milestone 4B plain-text/ANSI/BiDi frontend escaping (F-12) and proxy/shared multi-worker SSE connection limits (F-13).
  6. Independent external security review & pen-test sign-off before flipping `KIKIZA_HARDENED_RUNTIME_CONFIRMED=true`.

# Threat Model & Abuse-Case Checklist — Milestone 4A (PRAXIS LIVE Execution Foundation)

> **Status:** Active Pre-Implementation Threat Model (per `AGENTS.md` §8)
> **Public execution status:** **DISABLED by default** (`PRAXIS_EXECUTION_ENABLED=false` enforced in `production`; plain Docker `runc` is **strictly local-development infrastructure only**). Public or pilot student code execution **must NOT** be enabled until a hardened runtime (**gVisor `runsc`, Firecracker microVMs, or Kata Containers**) is evaluated on a dedicated isolated execution host and an independent security review passes.
> **Related ADRs:** `ADR-0004` (Python-first), `ADR-0005` (Separate execution worker), `ADR-0010` (SSE streaming with PostgreSQL event notification).

---

## 1. Trust Boundaries

```text
[1] Untrusted Browser (code, stdin, cookies, CSRF header, Last-Event-ID)
         │  Same-origin HTTPS/HTTP + HttpOnly session + X-CSRF-Token
         ▼
[2] Next.js Proxy / Frontend (never authoritative; blocks /internal/*)
         │  Proxied API & unbuffered SSE (/api/v1/execution/jobs/{id}/events)
         ▼
[3] FastAPI Modular Monolith (trusted control plane)
    • Sole owner of PostgreSQL, user sessions, hidden expected outputs, rubrics
    • NEVER runs student code; NEVER receives Docker socket
    • Validates ALL worker results as UNTRUSTED data
         │  Narrow internal HTTP channel (/internal/v1/worker/*)
         │  Scoped bearer token (hmac.compare_digest), private network only
         ▼
[4] worker-exec Coordinator (trusted execution infrastructure; separate host/VM in prod)
    • SOLE component allowed to call container runtime / Docker daemon
    • Holds NO DB credentials, NO LLM keys, NO user session secrets
    • Spawns ephemeral sandbox containers; reaps expired/orphaned containers
         │  Container runtime boundary (Docker runc locally; gVisor/Firecracker/Kata prod)
         ▼
[5] Ephemeral Python 3.14 Sandbox Container (UNTRUSTED EXECUTION ZONE)
    • Non-root UID (65532), RO rootfs, tiny noexec tmpfs /tmp, --network=none
    • All Linux caps dropped, no-new-privileges, strict cgroup v2 CPU/mem/PID/time caps
    • Receives ONLY submitted source code + single-run stdin input
    • Zero Docker socket, zero host mounts, zero env secrets, zero expected outputs
```

---

## 2. Threats, Attack Scenarios, Mitigations & Verification

| # | Threat / Abuse Case | Mitigation | Mandatory Test |
|---|---|---|---|
| **T1** | **Arbitrary code execution in FastAPI or host OS** | Student code runs exclusively inside ephemeral Linux sandbox containers launched by `worker-exec`. FastAPI has zero `exec`/`subprocess` code execution paths and zero Docker socket access. No host fallback ever exists: if worker/Docker is unavailable, jobs fail closed (`worker_unavailable` / timed out). | Verify FastAPI never executes code when worker is stopped; assert job reports `worker_unavailable` / remains queued then fails closed. |
| **T2** | **Sandbox escape & kernel exploitation** | Defense-in-depth container hardening: non-root (`65532:65532`), `--read-only`, `--network=none`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--pids-limit=32`, `--ulimit nofile=64:64`, `--memory=128m --memory-swap=128m`, `--cpus=1.0`, `tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m`. **Plain Docker `runc` is dev-only** — production requires gVisor/Firecracker/Kata on a disposable isolated host/VM. | Real Docker adversarial tests verifying non-root UID, cap drop, RO rootfs, no `/var/run/docker.sock`, no env secrets, no network. |
| **T3** | **Resource exhaustion / DoS (CPU, RAM, fork bomb, disk, stdout flood)** | Strict cgroup v2 limits (`128 MiB` RAM / no swap, `1.0` CPU, `32` PIDs), `3s` external wall-clock kill (`docker kill` + `docker rm -f`), `16 MiB` `/tmp` tmpfs, coordinator-enforced `64 KiB` stdout/stderr read cap (never trusting sandbox self-reporting), `32 KiB` source cap, `16 KiB` stdin cap. Per-user rate limit (`10/min`) + max `2` active jobs per user. | Real Docker adversarial tests: infinite loop (`while True: pass`), memory bomb (`bytearray(512*1024*1024)`), fork bomb (`os.fork()` loop), `/tmp` disk flood, and stdout flood (`while True: print('x'*10000)`). |
| **T4** | **Filesystem & network exfiltration** | `--network=none` removes all network interfaces except loopback inside netns. RO rootfs blocks writes outside tiny `/tmp`. Zero host bind mounts, zero Docker socket mounts, clean minimal environment (`HOME=/tmp`, `PYTHONDONTWRITEBYTECODE=1`, `PYTHONNOUSERSITE=1`). | Real Docker tests: `socket.create_connection` fails, writing `/etc` or `/app` or `/sandbox` fails `EROFS`, reading `/var/run/docker.sock` fails `ENOENT`, `os.environ` contains zero secrets. |
| **T5** | **Hostile Python objects crashing or executing inside the tracer** | PEP 669 (`sys.monitoring`) tracer dispatches **strictly by exact `type(val) is ...`** (never `isinstance`, never calling `__repr__`, `__str__`, `__getattr__`, `@property`, descriptors, or `str(exc)` on custom classes). Unsupported objects emit opaque descriptors `{"kind": "opaque", "type_name": ...}`. Synthetic `obj_N` identity IDs prevent cycles and avoid leaking raw `id()` addresses. Step counter & wall-clock watchdog checked *before* serializing each frame. | Golden-trace unit tests + hostile-object tests: `__repr__` raises/loops, `@property` has side effects, `__getattr__` mutates global state, custom `Exception.__str__` raises, deeply nested & cyclic structures, trace step & byte caps. |
| **T6** | **Coordinator compromise / Docker daemon exposure** | Docker daemon socket is effectively root-equivalent on the execution host — mounted **only** into `worker-exec` (never FastAPI, never sandbox). Worker host holds zero DB credentials, zero LLM keys, zero user session secrets, and zero ambient cloud credentials; uses a disposable isolated network segment in production. Ephemeral scoped worker token (`PRAXIS_WORKER_TOKEN`) verified via `hmac.compare_digest`. | Config & compose verification: FastAPI container/process has no Docker socket; sandbox has zero socket/env/secrets; wrong/missing `PRAXIS_WORKER_TOKEN` returns `401` on `/internal/v1/worker/*`. |
| **T7** | **Internal API exposure to browsers / spoofing worker results** | `/internal/v1/worker/*` is **not** proxied by `next.config.ts` rewrites (and must be blocked at public reverse proxy). Every result submission requires matching `PRAXIS_WORKER_TOKEN`, active `job_id`, matching `lease_token`, strict Pydantic schema (`extra="forbid"`), status enum allowlist, and byte caps. FastAPI treats all worker outputs as **untrusted data**. | Negative tests: `/internal/v1/worker/*` rejects missing/wrong bearer token (`401`), wrong `lease_token` (`409`/`403`), oversized stdout/trace (`422`), invalid status enum (`422`). |
| **T8** | **Hidden test-case exfiltration & reward hacking** | `coding_test_cases.expected_output` **never** leaves FastAPI and **never** enters the coordinator or sandbox. Only single-run `stdin_text` is passed to student code per test. FastAPI computes pass/fail strictly server-side. Responses for `is_hidden=true` tests return only pass/fail + sanitized category hint (zero raw hidden stdin, stdout, or expected output). | Integration tests asserting claim payload omits `expected_output`, `GET /topics/...` omits test cases, and submission feedback hides raw hidden output/expected values. |
| **T9** | **Cross-student job access & IDOR** | All student execution endpoints (`GET /execution/jobs/{id}`, `POST /execution/jobs/{id}/cancel`, `GET /execution/jobs/{id}/events`, `GET /me/submissions`) derive `user_id` strictly from the authenticated `HttpOnly` session and query `WHERE id = :id AND user_id = :current_user_id`. Foreign and non-existent job IDs both return identical `404`. | Negative tests: Student B attempting to fetch, cancel, or open SSE stream for Student A's job returns `404` and emits zero events. |
| **T10** | **SSE spoofing, leakage, buffering & dropped events** | `LISTEN/NOTIFY` alone is **not** durable! Persist monotonic events in **`execution_job_events (job_id, seq, event_type, payload_json, created_at)`** alongside `NOTIFY praxis_exec_jobs` (carrying minimal `{job_id, seq}` only — zero code/output/tokens/PII). On SSE connect or reconnect with `Last-Event-ID`, replay all persisted events with `seq > last_id`, then await wakeup notifications with DB re-check. Heartbeat `: keep-alive` every `15s`, `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, per-user open SSE stream cap (`4`), max stream duration (`60s`, reconnectable), clean terminal close. | Integration/SSE tests: disconnect & reconnect with `Last-Event-ID` replays missed events with zero gaps/duplicates; cross-student SSE returns `404`; `NOTIFY` payload contains zero student source/stdout; headers include `X-Accel-Buffering: no` & `no-transform`. |
| **T11** | **Coordinator crash, orphaned containers & zombie jobs** | Job leases expire (`lease_expires_at`, max `2` attempts). Coordinator labels every sandbox container `praxis.job_id=<id>` and `praxis.managed=true`, forces `docker rm -f` in `finally`, and runs an orphan reaper on startup and periodically removing any managed container older than TTL. | Test verifying container is removed after normal run, timeout, and error; test stale container cleanup by label and expired lease recovery/fail-closed behavior. |
| **T12** | **Anonymous compute abuse & CSRF** | Code execution is **authenticated-only** (requires valid `HttpOnly` session + `X-CSRF-Token` + Origin/`Sec-Fetch-Site` check on `POST /execution/jobs`, `POST .../cancel`, `POST /exercises/.../submit`). Signed-out visitors still retain the client-side Binary Search visualizer and stateless MCQ demo. | Unauthenticated `POST /execution/jobs` → `401`; missing `X-CSRF-Token` → `403`. |

---

## 3. Mandatory Gates Before Any Public / Pilot Execution

1. Keep `PRAXIS_EXECUTION_ENABLED=false` by default in `production` (startup check refuses `PRAXIS_ENV=production` + `PRAXIS_EXECUTION_ENABLED=true` unless `PRAXIS_HARDENED_RUNTIME_CONFIRMED=true` is explicitly set after evaluation).
2. Evaluate and deploy a hardened runtime (**gVisor `runsc`, Firecracker, or Kata Containers**) on a **dedicated, disposable Linux execution host/VM** isolated from API and PostgreSQL networks.
3. Configure reverse proxy (`nginx` / Caddy / cloud LB) with `proxy_buffering off`, `proxy_read_timeout >= 90s`, and explicit block on `/internal/*`.
4. Complete an independent penetration test / security review covering sandbox escape, tracer safety, worker auth, hidden-test protection, and SSE load/burst handling.
5. Note on `worker-host` compromise: assume worst-case sandbox escape compromises the execution host; store zero DB/LLM/signing secrets there, rotate `PRAXIS_WORKER_TOKEN`, and rebuild worker hosts ephemerally.

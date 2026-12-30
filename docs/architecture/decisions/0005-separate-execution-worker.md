# ADR-0005: Separate Execution Worker for KIKIZA LIVE

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

KIKIZA LIVE executes **arbitrary, untrusted student code**. Running untrusted code inside the FastAPI API process (or directly on a developer's Windows host) exposes database credentials, application secrets, student data, internal networks, and host availability to severe security and DoS risks.

## Decision

Run all untrusted code execution inside a **separately isolated Linux execution worker** (`worker-exec`) deployed on a dedicated execution host/VM separate from the API and PostgreSQL hosts. Split it into two strict trust layers:

1. **Worker coordinator (trusted infrastructure):** Polls queued jobs through a narrow, service-authenticated internal endpoint on FastAPI (which owns the PostgreSQL queue table) — keeping **zero direct PostgreSQL credentials**, **no LLM keys**, and **no user-facing secrets** in the worker. The coordinator is the **only** component with access to the container runtime / Docker daemon. Because Docker daemon access is highly privileged (effectively root-equivalent on the host), it must be treated as a **host-security boundary** and **never** exposed to FastAPI or to untrusted sandbox containers.
2. **Untrusted sandbox container (ephemeral per job):** Receives only narrowly scoped per-job data (submitted source and single-run input) and tiny ephemeral temporary storage. It must **never** receive Docker socket mounts, host credentials, application secrets, or unrestricted host mounts.

Each sandbox execution must enforce defense-in-depth limits: non-root user, `--network=none`, read-only root filesystem, small size-capped ephemeral `tmpfs` `/tmp`, dropped Linux capabilities, `no-new-privileges`, seccomp filtering, strict CPU/memory/PID/wall-clock limits, and capped stdout/stderr/trace sizes. **Ordinary Docker (`runc`) defaults alone are NOT sufficient for production arbitrary-code execution** — production deployments require hardened isolation (**gVisor, Firecracker, or Kata Containers**) selected through a separate evaluation.

Expected grading outputs, assertions, and rubrics never enter the sandbox. Returned worker results must be validated as **untrusted data** by the API and `Assessment Engine`. If the coordinator, Docker daemon, or sandbox fails, fail closed with explicit infrastructure/timeout/error states and **never** fall back to running student code on FastAPI or the host OS.

## Threat Note — Worker-Host Compromise

Treat a full escape from a sandbox onto the execution host as a credible worst-case scenario: isolate the execution host/VM from the API and database network segments, store zero ambient cloud/DB/signing secrets on it, rotate ephemeral worker tokens tightly, and treat worker hosts as disposable.

## Alternatives Considered

1. **In-process / subprocess execution inside FastAPI:** Rejected — unacceptable security and reliability risk (RCE, secret exposure, OOM/fork-bomb taking down the API).
2. **Mounting Docker socket into FastAPI:** Rejected — gives the public-facing API process root-equivalent host control.
3. **Immediate reliance on a paid third-party judge API only:** Rejected as sole architecture — adds vendor lock-in, privacy exposure, recurring cost, and limits custom bounded execution tracing. (May still be evaluated if needed.)

## Consequences

- **Positive:** Hard trust boundary protecting secrets, DB, API, and host; clear failure behavior; independent horizontal scaling during classroom bursts; safe pluggability for future C/C++ images.
- **Negative / Risk:** Higher setup and operational complexity (separate worker host, lease/reaper handling, hardened production runtime evaluation); requires Linux container runtime (Docker Desktop + WSL2 locally) and adversarial security testing before launch.

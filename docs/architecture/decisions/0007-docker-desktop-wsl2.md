# ADR-0007: Docker Desktop with WSL2 for Local Development

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

The primary development machine runs **Windows 11 Home** (`10.0.26300`), which does not support Hyper-V-backed Docker containers directly but fully supports **WSL2**. Official Docker Desktop documentation specifies:

- **Standard Docker Desktop (WSL2 backend):** requires **WSL `2.1.5` or later**. Local installed **`WSL 2.5.10.0`** (kernel `6.6.87.2-1`) **satisfies** this baseline.
- **Enhanced Container Isolation (ECI):** requires **WSL `2.6` or later** (with Linux kernel `>=6.3.0`). Local installed **`WSL 2.5.10.0` does NOT satisfy ECI**; running an elevated `wsl --update` is required if ECI is desired.

Verified host prerequisites on `2026-12-23`: Windows 11 Home 64-bit (`10.0.26300`), 15.69 GB RAM, `LanmanServer` running (`Automatic`), `vmcompute` running. Official package identified via `winget`: `Docker.DockerDesktop` **`4.103.0`** (released `2026-12-14`).

## Decision

Use **Docker Desktop for Windows** configured with the **WSL2 backend** for local development, PostgreSQL parity, and Linux execution-worker containers. Do not introduce alternative container runtimes without owner approval, and do not modify unrelated WSL distributions (`Ubuntu-24.04`, `kali-linux`).

## Alternatives Considered

1. **Native Windows installs of Postgres / raw Windows subprocess runners:** Rejected — diverges sharply from Linux production, cannot enforce Linux seccomp/cgroup isolation, and increases onboarding drift.
2. **Alternative runtimes (Podman / Rancher Desktop):** Rejected per owner decision to standardize on official Docker Desktop with WSL2.

## Consequences

- **Positive:** Reliable Windows-to-Linux parity, realistic local testing of sandbox restrictions, consistent Compose-based onboarding.
- **Negative / Risk:** Requires manual administrator approval (UAC), license acceptance, and potentially a system restart to install Docker Desktop. Until installed, container-based verification cannot run locally.

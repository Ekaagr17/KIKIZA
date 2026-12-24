# PRAXIS — Technology Stack & Version Strategy

> **Status:** Foundation Phase — Approved Stack & Pinned Versions (Milestone 1C completed `2026-12-23`).
> Do not install or introduce unlisted core tools (e.g., pnpm, alternative container runtimes, Redis) without owner approval.

---

## 1. Core Stack Summary

| Layer | Selection | Role | Status |
|---|---|---|---|
| **Frontend Framework** | **Next.js** (App Router, React, TypeScript) | Web UI (Student, Faculty, Landing, mobile-responsive) | Approved (`16.5.3` scaffolded in 1C) |
| **Package Manager** | **npm** (with npm workspaces) | JS/TS dependency management & monorepo workspace | Approved (ADR-0003, `11.21.3`) |
| **2D Visualizations** | **D3 / SVG** | Deterministic interactive CS diagrams & algorithms | Approved |
| **3D Visualizations** | **Three.js** | Selective 3D visualizations where spatial depth helps | Approved (later phase) |
| **Backend Framework** | **Python + FastAPI** | Modular monolith HTTP/streaming API | Approved (ADR-0002, `0.168.4`) |
| **Validation / Schemas** | **Pydantic v2** | Request/response validation & OpenAPI 3.1 contract | Approved (`2.14.4`) |
| **ORM & Migrations** | **SQLAlchemy 2.x + Alembic** | Relational data layer & forward-only migrations | Approved (`2.1.10` / `1.20.1`) |
| **Password Hashing** | **`argon2-cffi` (Argon2id)** | Off-loop bounded-concurrency password hashing (`64 MiB`, `t=3`, `p=4`, semaphore cap `4`) | Pinned in 2B (`25.1.0`, wheels `26.2.0`) |
| **Primary Database** | **PostgreSQL** | Relational data, JSONB metadata, evidence log | Approved (ADR-0006, `18.7`) |
| **PostgreSQL Driver** | **`psycopg` (v3)** | Unified sync/async driver (`postgresql+psycopg://` required; `psycopg[binary] 3.3.10`) | Pinned in 1C |
| **Execution Worker** | **Separate Linux worker (Python first)** | Isolated PRAXIS LIVE coordinator + ephemeral Python 3.14 sandbox (`praxis-sandbox-python:dev`, PEP 669 `sys.monitoring` safe tracer); plain Docker `runc` is **dev-only** — public execution disabled pending gVisor/Firecracker/Kata evaluation | Foundation in 4A (ADR-0004, ADR-0005, ADR-0010) |
| **Local Dev Environment** | **Docker Desktop (WSL2 backend)** | Local Postgres, Linux sandbox parity, Compose | Approved (ADR-0007, `4.103.0`) |
| **Cache / Queue** | **Deferred (`Redis` later only if justified)** | Start with Postgres-backed jobs initially | Deferred |

---

## 2. Verified Runtime & Platform Version Targets

Selections below were verified against official lifecycle and compatibility documentation (checked `2026-12-23`):

### Node.js — **`26.15.1` Active LTS** (pinned in `.nvmrc`, `engines: >=26.15.1 <27`)
- **Verified lifecycle:** Node.js 26 (*Lithium*) entered **Active LTS** on October 28, 2026 (starting at `26.13.0`) and is supported until **April 30, 2029**.
- **Pinned patch:** **`v26.15.1`** (released December 17, 2026; follows the December 9, 2026 security release `v26.15.0` and fixes a critical `JSON.parse` memory-corruption vulnerability).
- **Compatibility:** Next.js 16 requires Node.js `>=20.9.0`; Node 26 LTS satisfies this comfortably with long active support.
- **Local machine state:** Pre-existing global/User-PATH `v26.10.0` (pre-LTS, `npm 11.19.1`) is preserved untouched. Official **`v26.15.1`** (`npm 11.21.3`) is installed **side-by-side** (SHA-256 verified) at `%LOCALAPPDATA%\Programs\node-v26.15.1-win-x64` without altering global PATH; `.npmrc` sets `engine-strict=true` so `npm install` rejects older versions.
- **Fallback:** **Node.js 24 LTS (*Krypton*)** (Maintenance LTS until April 30, 2028) if a critical npm native package fails on Node 26.

### Python — **`3.14.10` (Active Bugfix)** (pinned in `.python-version`, `requires-python = ">=3.14,<3.15"`)
- **Verified lifecycle:** Python 3.14 (first released October 2025) is in the **Bugfix** phase (active support) with EOL in **October 2030**. Python 3.13 is in Security-fixes-only (EOL October 2029); Python 3.12 is in Security-fixes-only (EOL October 2028).
- **Pinned patch:** **`3.14.10`** (`uv`-managed build; upstream `3.14.11` released December 8, 2026, not yet in `uv` downloads as of `2026-12-23`).
- **Verified ecosystem compatibility with Python 3.14:**
  - **FastAPI:** Requires Python 3.10+ (`0.168.4` locked).
  - **Pydantic:** Requires **v2.12+** for Python 3.14 support (`2.14.4` locked; Pydantic v1 is incompatible with 3.14).
  - **SQLAlchemy:** Requires **v2.0.41+** (`sqlalchemy[asyncio] 2.1.10` locked with `greenlet 3.5.6`).
  - **Alembic:** Requires **v1.20.0+** (`1.20.1` locked).
  - **PostgreSQL driver:** **`psycopg` v3** (`psycopg[binary] 3.3.10` locked; explicit `postgresql+psycopg://` scheme enforced in config validation). On Windows Python 3.14, `praxis_api.core.runtime:create_event_loop` provides `SelectorEventLoop` via `uvicorn --loop` without deprecated `set_event_loop_policy`.
  - **Password hashing:** **`argon2-cffi 25.1.0`** (`argon2-cffi-bindings 26.2.0` pre-compiled Python 3.14 wheels verified on Windows). Default `64 MiB / t=3 / p=4`: single hash `140.2 ms`, verify `137.2 ms`; `4` concurrent (`sem=4`): `281.6 ms`; `8` concurrent (`sem=2`/`4`): `423.9 ms` / `351.4 ms`. Capped by `asyncio.Semaphore` (`praxis_argon2_max_concurrent=4` default → `<= 256 MiB` ceiling per worker; fast-fail `503` + `Retry-After` on saturation).
- **Local machine state:** Pre-existing global Python `3.14.2` (`pip 26.3.1`) and `3.13.17` are preserved untouched; `uv 0.13.9` manages **`cpython-3.14.10`** in `apps/api/.venv`.
- **Fallback & risk note:** **Python 3.13** (`3.13.17` already present locally) remains a stable fallback inside Docker images *only* if a future PDF-extraction or ML native C-extension lacks Python 3.14 wheels. Keep local and container minor versions aligned.

### PostgreSQL — **`18.7`** (pinned as `postgres:18.7-alpine` in `infra/docker/docker-compose.yml`)
- **Verified lifecycle:** PostgreSQL supports each major version for 5 years. As of November 2026:
  - PostgreSQL **19** (released Nov 2026, EOL Nov 2031) — brand new.
  - PostgreSQL **18** (released 2025, EOL **Nov 2030**) — selected balance of maturity and long support.
  - PostgreSQL **17** (EOL Nov 2029), **16** (EOL Nov 2028), **15** (EOL Nov 2027); **14** reached EOL Nov 12, 2026.
- **Volume convention:** Uses PostgreSQL 18's official `/var/lib/postgresql` mount path with named volume `praxis_postgres_data`, bound strictly to `127.0.0.1`.

---

## 3. Why Each Core Choice Was Selected

- **Next.js (TypeScript):** Strong React ecosystem, SSR/CSR flexibility (editorial landing page + rich interactive workspace/PRAXIS LIVE), mature routing and bundling, good accessibility tooling.
- **npm workspaces:** Already installed with Node.js, zero extra package-manager installation friction, supports monorepo workspaces cleanly for early milestones.
- **Python + FastAPI:** First-class typing/OpenAPI contract generation via Pydantic v2, strong async I/O, natural ecosystem alignment for future PDF curriculum extraction, code-execution tooling, analytics, and AI orchestration.
- **SQLAlchemy 2.x + Alembic:** Explicit relational modeling, strong migration discipline, mature PostgreSQL support (`JSONB`, constraints, RLS compatibility), avoids ORM lock-in or magic.
- **PostgreSQL:** ACID guarantees, rich relational + `JSONB` capabilities, strong multi-tenant isolation options, handles early job queues cleanly without adding Redis prematurely.
- **D3/SVG + selective Three.js:** Keeps common CS visualizations lightweight, crisp, inspectable, and accessible; reserves WebGL/3D complexity strictly for concepts where depth genuinely improves intuition.
- **Docker Desktop (WSL2):** Matches Linux production environment on Windows 11 Home, enables real Linux container isolation for PRAXIS LIVE development, eliminates "works on Windows, breaks on Linux" drift.

---

## 4. Project-Local Version Management (Implemented in Milestone 1C)

Global system runtimes are left untouched. Project-level pins enforce consistency:

- Node.js: `.nvmrc` (`26.15.1`), `.npmrc` (`engine-strict=true`), and `"engines"` in root `package.json`.
- Python: `.python-version` (`3.14.10`), `requires-python = ">=3.14,<3.15"` in `apps/api/pyproject.toml`, locked in `apps/api/uv.lock`.
- Containers: Exact patch tag (`postgres:18.7-alpine` — no floating `:latest`).

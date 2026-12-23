# PRAXIS — Technology Stack & Version Strategy

> **Status:** Foundation Phase — Approved Stack & Verified Version Targets (as of December 2026).
> Versions are documented here before scaffolding in Milestone 1C. Do not install or introduce unlisted core tools (e.g., pnpm, alternative container runtimes, Redis) without owner approval.

---

## 1. Core Stack Summary

| Layer | Selection | Role | Status |
|---|---|---|---|
| **Frontend Framework** | **Next.js** (App Router, React, TypeScript) | Web UI (Student, Faculty, Landing, mobile-responsive) | Approved (scaffold in 1C) |
| **Package Manager** | **npm** (with npm workspaces) | JS/TS dependency management & monorepo workspace | Approved (ADR-0003) |
| **2D Visualizations** | **D3 / SVG** | Deterministic interactive CS diagrams & algorithms | Approved |
| **3D Visualizations** | **Three.js** | Selective 3D visualizations where spatial depth helps | Approved (later phase) |
| **Backend Framework** | **Python + FastAPI** | Modular monolith HTTP/streaming API | Approved (ADR-0002) |
| **Validation / Schemas** | **Pydantic v2** | Request/response validation & OpenAPI 3.1 contract | Approved (FastAPI core) |
| **ORM & Migrations** | **SQLAlchemy 2.x + Alembic** | Relational data layer & forward-only migrations | Approved |
| **Primary Database** | **PostgreSQL** | Relational data, JSONB metadata, evidence log | Approved (ADR-0006) |
| **Async PG Driver** | **`psycopg` (v3) or `asyncpg`** | Finalize during 1C scaffold; both support Python 3.14 | Pending 1C pin |
| **Execution Worker** | **Separate Linux worker (Python first)** | Isolated PRAXIS LIVE code execution & tracing; C/C++ later | Approved (ADR-0004, ADR-0005) |
| **Local Dev Environment** | **Docker Desktop (WSL2 backend)** | Local Postgres, Linux sandbox parity, Compose | Approved (ADR-0007) |
| **Cache / Queue** | **Deferred (`Redis` later only if justified)** | Start with Postgres-backed jobs initially | Deferred |

---

## 2. Verified Runtime & Platform Version Targets

Selections below were verified against official lifecycle and compatibility documentation (checked `2026-12-23`):

### Node.js — **`26.x` Active LTS (`>=26.15.1 <27`)**
- **Verified lifecycle:** Node.js 26 (*Lithium*) entered **Active LTS** on October 28, 2026 (starting at `26.13.0`) and is supported until **April 30, 2029**.
- **Latest verified patch (as of `2026-12-23`):** **`v26.15.1`** (released December 17, 2026; follows the December 9, 2026 security release `v26.15.0` and fixes a critical `JSON.parse` memory-corruption vulnerability).
- **Compatibility:** Next.js 16 requires Node.js `>=20.9.0`; Node 26 LTS satisfies this comfortably with long active support.
- **Local machine state:** Pre-existing global/User-PATH `v26.10.0` (pre-LTS, `npm 11.19.1`) is preserved untouched. Official **`v26.15.1`** (`npm 11.21.3`) is installed **side-by-side** (SHA-256 verified) at `%LOCALAPPDATA%\Programs\node-v26.15.1-win-x64` without altering global PATH, ready to pin via `.nvmrc` / `.node-version` in Milestone 1C.
- **Fallback:** **Node.js 24 LTS (*Krypton*)** (Maintenance LTS until April 30, 2028) if a critical npm native package fails on Node 26.

### Python — **`3.14.x` (Active Bugfix)**
- **Verified lifecycle:** Python 3.14 (first released October 2025) is in the **Bugfix** phase (active support) with EOL in **October 2030**. Python 3.13 is in Security-fixes-only (EOL October 2029); Python 3.12 is in Security-fixes-only (EOL October 2028).
- **Latest verified patch (as of `2026-12-23`):** **`3.14.11`** (released December 8, 2026). Latest `uv`-downloadable managed build checked `2026-12-23` is `cpython-3.14.10`.
- **Verified ecosystem compatibility with Python 3.14:**
  - **FastAPI:** Requires Python 3.10+.
  - **Pydantic:** Requires **v2.12+** for Python 3.14 support (Pydantic v1 is incompatible with 3.14 and must not be used).
  - **SQLAlchemy:** Requires **v2.0.41+** (or 2.1+) for Python 3.14 support.
  - **Alembic:** Requires **v1.20.0+** for Python 3.14 support (also requires SQLAlchemy 2.0+).
  - **PostgreSQL drivers:** `asyncpg >=0.31.0` and `psycopg` (Psycopg 3.3+) officially support Python 3.14.
- **Local machine state:** Pre-existing global Python `3.14.2` (`pip 26.3.1`) and `3.13.17` are preserved untouched; `uv 0.13.9` manages **`cpython-3.14.10`** side-by-side (`%APPDATA%\uv\python\cpython-3.14.10-windows-x86_64-none\python.exe`, `%USERPROFILE%\.local\bin\python3.14.exe`).
- **Fallback & risk note:** **Python 3.13** (`3.13.17` already present locally) remains a stable fallback inside Docker images *only* if a future PDF-extraction or ML native C-extension lacks Python 3.14 wheels. Never mix incompatible local and container minor versions silently — pin the selected version in `pyproject.toml`, `.python-version`, and container images during Milestone 1C.

### PostgreSQL — **`18.x` (Target)**
- **Verified lifecycle:** PostgreSQL supports each major version for 5 years. As of November 2026:
  - PostgreSQL **19** (released Nov 2026, EOL Nov 2031) — brand new.
  - PostgreSQL **18** (released 2025, EOL **Nov 2030**) — recommended balance of maturity and long support.
  - PostgreSQL **17** (EOL Nov 2029), **16** (EOL Nov 2028), **15** (EOL Nov 2027); **14** reached EOL Nov 12, 2026.
- *Action for Milestone 1C:* Pin the exact supported `postgres:18.x` patch tag when creating local Docker Compose config.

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

## 4. Project-Local Version Management (Plan for Milestone 1C)

Do **not** uninstall or replace global system runtimes unnecessarily. In Milestone 1C, pin versions at the project level:

- Node.js: `.nvmrc` / `.node-version` + `"engines"` field in root `package.json`.
- Python: `.python-version` + `requires-python` in `pyproject.toml` + isolated virtual environment (`.venv/` or `uv`).
- Containers: Exact major/minor base image tags (no floating `:latest`).

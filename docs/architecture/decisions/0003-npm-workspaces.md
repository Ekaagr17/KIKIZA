# ADR-0003: npm and npm Workspaces Initially

- **Status:** Accepted (Owner Approved)
- **Date:** 2026-12-23

## Context

The frontend and shared UI/contract/simulation packages will be managed in a JavaScript/TypeScript workspace. Currently `npm` (bundled with Node.js) is already installed locally; `pnpm`, `yarn`, and `corepack` are not.

## Decision

Use **npm** and **npm workspaces** initially for JavaScript/TypeScript package management and workspace orchestration. Do not introduce `pnpm`, `yarn`, or alternative JS package managers without explicit owner approval.

## Alternatives Considered

1. **pnpm:** Faster disk usage and stricter dependency isolation, but introduces an additional required tool and setup friction before application code even exists.
2. **Yarn:** Viable alternative, but adds no compelling advantage over npm for the initial repository scope.

## Consequences

- **Positive:** Zero extra installation burden; works out of the box with Node.js and standard CI runners; single lockfile (`package-lock.json`).
- **Negative / Risk:** Slightly slower installs and less strict phantom-dependency isolation than pnpm.
- **Mitigation:** Keep dependency trees lean, audit imports, commit `package-lock.json`, and revisit only if workspace scale clearly warrants switching.

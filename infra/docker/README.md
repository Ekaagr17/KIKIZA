# PRAXIS — Local PostgreSQL (Docker Compose)

> **Scope:** PostgreSQL 18 only. No Redis, no speculative tables, no public network binding.

## Note on PostgreSQL 18 Volume Path

Official PostgreSQL 18 container images mount persistent data at `/var/lib/postgresql` (major-version subdirectories are managed inside it).

## Quick Start

1. Copy the environment template (never commit `.env`):
   ```powershell
   Copy-Item infra/docker/.env.example infra/docker/.env
   ```
2. Edit `infra/docker/.env` and set a strong local `POSTGRES_PASSWORD`.
3. If host port `5432` conflicts with another local Postgres instance, set `POSTGRES_PORT` (e.g., `5433`) in `infra/docker/.env` and update `DATABASE_URL` in `apps/api/.env`.
4. Start PostgreSQL:
   ```powershell
   npm run db:up
   ```
5. Check health:
   ```powershell
   npm run db:status
   ```
6. Stop PostgreSQL (data is preserved in named volume `praxis_postgres_data`):
   ```powershell
   npm run db:down
   ```

To inspect logs:
```powershell
npm run db:logs
```

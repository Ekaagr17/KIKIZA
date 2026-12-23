# Curriculum Packs & Schema

- **`curriculum/source/`** — Gitignored. Protected/proprietary source handbooks. **Never** read, ingest, or commit without explicit authorization.
- **`curriculum/staging/`** — Gitignored. Intermediate unverified extraction drafts.
- **`curriculum/packs/`** — Committed **only** for IP-cleared or originally authored/synthetic packs (e.g., `demo-v1/`).

Validation, dry-run import, and completeness checks are run via:
- `npm run curriculum:validate`
- `npm run curriculum:import:demo`
- `npm run curriculum:report`

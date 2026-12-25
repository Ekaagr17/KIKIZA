# PRAXIS — Zero-Rupee Production Hosting & Public Code Execution Matrix

> **Status:** Research Baseline — **No purchases made, no subscriptions created, nothing deployed.**
> **Target:** 10 January 2027 (zero-rupee budget, free subdomain with HTTPS, strict security preservation).
> **Verified:** 2026-12-24 via live web documentation lookups (treat vendor quotas as subject to change; re-verify before signing up).

---

## 1. Zero-Rupee Hosting Stack Comparison

| Layer | Candidate | Verified Free Tier (2026) | Key Caveat / Blocker | Verdict |
|---|---|---|---|---|
| **Frontend (`apps/web`)** | **Vercel Hobby** *(free `.vercel.app` subdomain, TLS)* | Next.js native, global CDN, HTTPS | Hobby plan is non-commercial/personal; check institutional terms before pilot | **Recommended (MVP/Demo)** |
| **Frontend (Alt)** | **Cloudflare Pages** | Unlimited static/edge bandwidth, `.pages.dev` TLS | Next.js App Router needs OpenNext/adapter nuance | Viable backup |
| **Backend (`apps/api`)** | **Render Free Web Service** | **No credit card**, 750 instance-hrs/mo, native Python/Docker | **Sleeps after 15 min idle** (~50–60s cold start); do **not** use Render Free PG (expires in 30 days) | **Recommended (Zero-Card MVP)** |
| **Backend (Alt 1)** | **Oracle Cloud Always Free ARM** | Up to 4 ARM CPUs / 24 GB RAM, **24/7 never sleeps** | Credit card verification required (strict anti-fraud); frequent ARM region capacity shortages; self-managed Linux/TLS/backups | **Strongest Zero-Cost Dedicated Host (if signup succeeds)** |
| **Backend (Alt 2)** | **Koyeb / Fly.io** | Small serverless/microVM tiers | Card verification hold ($29 on Koyeb) or trial-only/usage billing (Fly.io) | Secondary |
| **Backend (Avoid)** | **Hugging Face Spaces** | Restricted general Docker compute | Shifted general Docker hosting toward paid tiers | **Not recommended** |
| **Database (`PostgreSQL 18`)** | **Neon Free** | **1 GB/project**, auto-sleeps after 5 min, **1–2s wake**, no 7-day manual pause, no 30-day expiry | Cold-start latency ~1–2s; verify PostgreSQL 18 availability & backups | **Recommended (Primary DB)** |
| **Database (Alt 1)** | **Aiven Free PG** | **1 GB**, 1 CPU / 1 GB RAM, **always-on (no sleep)** | Hard 1 GB ceiling; paid jump thereafter | **Strong Alternative (Zero Cold Start)** |
| **Database (Alt 2)** | **Supabase Free** | 500 MB DB + 1 GB storage, built-in Auth/RLS | **Pauses after 7 days inactivity** (manual unpause); no automated free backups | Secondary (requires weekly ping) |

---

## 2. Public Code Execution Sandbox Options (PRAXIS LIVE)

> **Non-negotiable invariant:** Plain Docker (`runc`) on local dev **must NEVER** be exposed to public multi-tenant student code. `PRAXIS_EXECUTION_ENABLED` stays `false` in production until one of the hardened paths below is implemented and security-reviewed.

| Option | Isolation Model | Zero-Rupee Feasibility | Security & Architecture Trade-offs | Recommendation |
|---|---|---|---|---|
| **Modal Starter** | **gVisor** (user-space kernel syscall interception) | **~$30/mo recurring free credit** | Python-native, fits existing coordinator-to-worker contract cleanly; no host Docker socket exposure on FastAPI | **Best Free Cloud Python Sandbox** (requires account verification & billing-cap review before enabling) |
| **E2B Hobby** | **Firecracker microVMs** (dedicated kernel per sandbox) | **One-time $100 credit** (10 concurrent, 1h max) | Strongest hardware VM isolation; credit is one-time (exhausts eventually) | Great for controlled pilot demo |
| **Oracle Always Free ARM + gVisor (`runsc`)** | **gVisor** on a **dedicated, isolated VM** (separate from API/DB) | **₹0 ongoing** (if Always Free signup + ARM capacity succeed) | Full control over `coordinator.py` + `runsc`; requires hardening OS, firewall, egress block, disk quotas, and security updates | **Best Long-Term Zero-Cost Self-Hosted Target** |
| **Pyodide (WASM in sandboxed browser Web Worker)** | Browser WASM sandbox (client CPU) | **₹0 unlimited**, zero server cost, zero cold start | **Not trustworthy for server-side grading** (client can spoof outputs); large initial WASM download (~10 MB); no native Linux/C++/real `sys.monitoring` server audit | **Optional Client-Side Playground Only** (never replace isolated server execution for graded `submit_tests`) |
| **Cloudflare Sandbox SDK** | Containers / V8 Isolates | Standard Workers free; Sandbox SDK typically needs Paid plan | Requires paid plan for full container sandbox | Deferred |

---

## 3. Production Blockers Still Requiring Owner Approval / Action

1. **Account & Hosting Selection:** Approve **Vercel Hobby + Render Free + Neon Free** (zero-card baseline) vs. **Oracle Always Free** (if card verification succeeds).
2. **Public Execution Runtime Selection:** Approve **Modal Starter (gVisor)**, **Oracle VM + gVisor**, or keeping server execution disabled publicly while offering an optional **client-side Pyodide playground** (clearly marked ungraded) until pilot approval.
3. **Auth Pre-Public-Launch Requirements (from `THREAT_MODEL_2B.md`):**
   - Email verification flow (needs free transactional email provider, e.g., Resend Free tier).
   - Password-reset flow (time-limited single-use hashed token).
   - Account deletion / GDPR & DPDP Act data-export/erasure flow.
4. **Operational Safeguards:**
   - Automated `pg_dump` encrypted backup schedule (external to free DB host, e.g., GitHub Actions artifact or free R2/object store).
   - Scheduled `cleanup_auth_state.py` invocation (cron / GitHub Actions or API startup sweep).
   - Reverse-proxy connection limits for multi-worker SSE (Audit F-13).
   - No `PRAXIS_HARDENED_RUNTIME_CONFIRMED=true` until independent sandbox verification completes.
5. **Official Curriculum Material:** Only synthetic demo content is currently loaded; official UPES syllabus requires written institutional permission before extraction/publication.

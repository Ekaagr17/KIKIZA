# KIKIZA Launch SEO Plan

Generated using the reusable `launch-seo-skill` workflow in `.agent/skills/launch-seo-skill` for `https://kikiza.vercel.app/` (backend API: `https://kikiza.onrender.com`).

## Scoreboard

| # | Item | Status | What was found or changed |
|---|---|---|---|
| 1 | Google Search Console | needs you | Verify `https://kikiza.vercel.app/` and submit `sitemap.xml`. |
| 2 | Google Analytics (GA4) | needs you | Optional. Create a web stream and add your `G-` ID to `apps/web/src/app/layout.tsx` if you want search and traffic data. |
| 3 | noindex tags | fixed | Public routes set `index: true, follow: true`. Private routes (`/login`, `/register`) set `index: false, follow: false`. |
| 4 | robots.txt | fixed | Added `apps/web/src/app/robots.ts` allowing Googlebot, Bingbot, GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, and PerplexityBot on public routes, blocking `/api/`, `/account`, `/admin`, `/dashboard`, `/progress`, `/login`, `/register`, and `/assessments/sessions/`. |
| 5 | Sitemap | fixed | Added `apps/web/src/app/sitemap.ts` with core routes plus dynamic subject, unit, and topic slugs fetched from `KIKIZA_API_INTERNAL_URL` with a 3.5s timeout fallback for Render cold starts. |
| 6 | Canonical host | fixed | Canonical URLs pinned to `https://kikiza.vercel.app` via `apps/web/src/lib/seo.ts`. Vercel handles single-hop HTTPS automatically. |
| 7 | Titles and descriptions | fixed | Added unique, length-bounded titles (<= 58 chars) and descriptions (<= 156 chars) across `/`, `/learn`, `/visualize`, `/practice`, `/assessments`, `/learn/subjects/[slug]`, and `/learn/topics/[slug]`. |
| 8 | Bing Webmaster Tools | needs you | Import directly from Google Search Console so Bing, ChatGPT search, and Copilot index KIKIZA. |
| 9 | Product Hunt launch | needs you | Launch kit ready below. Schedule for 12:01 am Pacific when ready. |
| 10 | scorebadge check (optional) | skipped | Disclosure: `scorebadge.com` is built by Jeet Bhanushali, author of `launch-seo-skill`. It is optional and no badge was added without your explicit opt-in. |
| W1 | Server-side rendering | done | Next.js App Router renders full HTML server-side on public pages and dynamic topic routes. |
| W4 | Structured data (JSON-LD) | fixed | Added `JsonLd.tsx` with `WebSite` + `SoftwareApplication` on `/`, `Course` + `BreadcrumbList` on subject pages, and `LearningResource` + `BreadcrumbList` on topic pages. |
| W5 | OpenGraph and Twitter cards | done | `apps/web/src/app/opengraph-image.tsx` serves a 1200x630 PNG preview card; all public pages emit `openGraph` and `twitter:card` metadata. |
| W7 | Custom 404 page | fixed | Added `apps/web/src/app/not-found.tsx` returning real HTTP 404 with links to `/`, `/learn`, and `/visualize`. |

## What I Fixed (Files)

- `apps/web/src/lib/seo.ts`: shared `SITE_URL`, default copy, and length-clamping helpers.
- `apps/web/src/app/robots.ts`: crawl rules for search and AI crawlers plus sitemap link.
- `apps/web/src/app/sitemap.ts`: dynamic sitemap with graceful timeout fallback for Render free tier sleep.
- `apps/web/src/app/not-found.tsx`: real 404 page styled in the Spider-Dex theme with navigation recovery links.
- `apps/web/src/components/JsonLd.tsx`: safe inline JSON-LD script component (escapes `<` to `\u003c`).
- `apps/web/src/app/layout.tsx`: root `metadataBase`, `robots`, canonical base, OpenGraph, and Twitter card defaults.
- `apps/web/src/app/page.tsx`: `WebSite` and `SoftwareApplication` (`EducationalApplication`, free offer) JSON-LD and homepage metadata.
- `apps/web/src/app/learn/page.tsx`, `visualize/page.tsx`, `practice/page.tsx`, `assessments/page.tsx`: unique titles, descriptions, canonicals, and social tags.
- `apps/web/src/app/learn/subjects/[slug]/page.tsx`: dynamic `generateMetadata`, `Course`, and `BreadcrumbList` JSON-LD.
- `apps/web/src/app/learn/topics/[slug]/page.tsx`: dynamic `generateMetadata`, `LearningResource`, and `BreadcrumbList` JSON-LD.
- `apps/web/src/app/login/page.tsx`, `register/page.tsx`: `robots: { index: false, follow: false }`.

## Your Clicks (Post-Deploy Checklist)

1. **Confirm Vercel env var**: In Vercel project settings, set `NEXT_PUBLIC_SITE_URL=https://kikiza.vercel.app` and `KIKIZA_API_INTERNAL_URL=https://kikiza.onrender.com`, then redeploy if changed.
2. **Verify Google Search Console**: Open `https://search.google.com/search-console`, add URL prefix property `https://kikiza.vercel.app/`, pick the HTML meta tag verification option (send me the tag value if you want it added to `layout.tsx`), and click Verify.
3. **Submit sitemap & request indexing**: In Search Console, open **Sitemaps**, submit `sitemap.xml`, then inspect `/`, `/learn`, and `/visualize` and click **Request indexing**.
4. **Validate Rich Results**: Paste `https://kikiza.vercel.app/` and one topic URL into `https://search.google.com/test/rich-results` and confirm `WebSite`, `SoftwareApplication`, `LearningResource`, and `BreadcrumbList` parse with zero errors.
5. **Test social preview cards**:
   - LinkedIn Post Inspector: `https://www.linkedin.com/post-inspector/`
   - X / Discord / WhatsApp: share `https://kikiza.vercel.app/` in a private draft or chat to confirm the 1200x630 PNG card renders crisply.
6. **Import into Bing Webmaster Tools**: Open `https://www.bing.com/webmasters`, sign in, pick **Import from Google Search Console**, and confirm `sitemap.xml` succeeds (Bing powers ChatGPT search and Copilot).
7. **Optional analytics & heatmaps**:
   - GA4 (`https://analytics.google.com`) and link it to Search Console under **Admin -> Product links -> Search Console links**.
   - Microsoft Clarity (`https://clarity.microsoft.com`) for free heatmaps and session recordings.
8. **Optional scorebadge audit**: `scorebadge.com` is created by the `launch-seo-skill` author (Jeet Bhanushali). You can run a free one-off check there if desired; no footer badge is included.

## Product Hunt Launch Kit (Draft)

- **Name**: KIKIZA
- **Tagline**: Visual CS deck with live browser C, Python, and Java tracing
- **Description**: Study B.Tech CS coursework with interactive algorithm, graph, CPU pipeline, and physics visualizers, Mermaid diagrams, KaTeX notes, and zero-setup C, Python, and Java memory tracing running right in your browser tab.
- **Topics**: Education, Developer Tools, Computer Science, Open Source
- **Gallery shot list**:
  1. Hero landing deck (`Memory | Pipeline | Trees` interactive schematic)
  2. Semesters 1 to 8 curriculum atlas with elemental type badges
  3. Visualizer Studio (DP / Huffman / Physics derivation with editable `InputDataBar`)
  4. `KIKIZA LIVE` C pointer & heap trace running in-browser with Visual Memory Graph
  5. Practice Hub & Mistake Bank

## Directories & Communities Worth Sharing With

1. GitHub repository README & Topics (`computer-science`, `visualizer`, `education`, `nextjs`, `fastapi`, `pyodide`)
2. Product Hunt & AlternativeTo (free software listing)
3. Hacker News (`Show HN`), `r/learnprogramming`, `r/compsci`, `r/Btechtards`, and university Discord/WhatsApp study groups
4. Dev.to or Hashnode write-up explaining the zero-cost Web Worker C/Java/Pyodide memory tracer architecture, linking back to `https://kikiza.vercel.app/`

Run this again in a week after deploying to check Google indexing coverage, Search Console queries, and Core Web Vitals on PageSpeed Insights (`https://pagespeed.web.dev`).

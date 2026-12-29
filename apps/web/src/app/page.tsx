import Link from "next/link";
import { ApiOfflineBanner } from "@/components/ApiOfflineBanner";
import { HeroTracePreview } from "@/components/HeroTracePreview";
import { SiteHeader } from "@/components/SiteHeader";

const BENTO_ROWS = [
  {
    index: "01",
    title: "Learn",
    copy: "Structured B.Tech CSE notes with KaTeX math and diagrams",
    href: "/learn",
    span: "bento-wide",
  },
  {
    index: "02",
    title: "Visualize",
    copy: "19 step-by-step tree, DP, pointer, and graph simulators",
    href: "/visualize",
    span: "bento-narrow",
  },
  {
    index: "03",
    title: "Practice",
    copy: "Server-graded problems with explanations after submit",
    href: "/practice",
    span: "bento-narrow",
  },
  {
    index: "04",
    title: "PRAXIS LIVE",
    copy: "Run and trace Python, C, and Java stack frames in Docker sandboxes",
    href: "/visualize",
    span: "bento-wide",
  },
] as const;

export default function HomePage() {
  return (
    <div className="page-shell">
      <SiteHeader active="overview" />

      <main id="main-content" className="main-content">
        <ApiOfflineBanner />

        <section className="hero-split" aria-labelledby="hero-heading">
          <div className="hero-left">
            <h1 id="hero-heading" className="hero-title">
              Stop memorizing code. Watch it run
            </h1>
            <p className="hero-copy">
              Step through live pointers, memory frames, and algorithms before
              your next exam
            </p>
            <div className="hero-actions">
              <Link href="/curriculum" className="action-button action-primary">
                Start Now
              </Link>
              <Link href="/visualize" className="action-button">
                Open Visualizer
              </Link>
            </div>
          </div>

          <HeroTracePreview />
        </section>

        <section className="bento-section" aria-label="Core workspace modes">
          <div className="bento-grid">
            {BENTO_ROWS.map((card) => (
              <Link
                key={card.index}
                href={card.href}
                className={`bento-card ${card.span}`}
              >
                <span className="bento-index mono">{card.index}</span>
                <h2 className="bento-title">{card.title}</h2>
                <p className="bento-copy">{card.copy}</p>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span>PRAXIS</span>
        </div>
      </footer>
    </div>
  );
}

import Link from "next/link";
import { ApiOfflineBanner } from "@/components/ApiOfflineBanner";
import { BentoArtwork } from "@/components/BentoArtwork";
import { HeroTracePreview } from "@/components/HeroTracePreview";
import { BlurText } from "@/components/react-bits/BlurText";
import { DotGrid } from "@/components/react-bits/DotGrid";
import { Magnet } from "@/components/react-bits/Magnet";
import { ShinyText } from "@/components/react-bits/ShinyText";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { SiteHeader } from "@/components/SiteHeader";

const BENTO_ROWS = [
  {
    index: "01",
    kind: "learn",
    title: "Learn",
    href: "/learn",
    span: "bento-wide",
  },
  {
    index: "02",
    kind: "visualize",
    title: "Visualize",
    href: "/visualize",
    span: "bento-narrow",
  },
  {
    index: "03",
    kind: "practice",
    title: "Practice",
    href: "/practice",
    span: "bento-narrow",
  },
  {
    index: "04",
    kind: "live",
    title: "PRAXIS LIVE",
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
          <DotGrid />

          <div className="hero-left">
            <ShinyText
              text="B.Tech CSE · Interactive Workbench"
              className="hero-eyebrow"
            />
            <h1 id="hero-heading" className="hero-title">
              <BlurText text="Stop memorizing code. Watch it run" />
            </h1>
            <p className="hero-copy">
              Step through live pointers, memory frames, and algorithms before
              your next exam
            </p>
            <div className="hero-actions">
              <Magnet>
                <Link
                  href="/curriculum"
                  className="action-button action-primary"
                >
                  Start Now
                </Link>
              </Magnet>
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
              <SpotlightCard
                key={card.index}
                className={`bento-card ${card.span}`}
              >
                <Link href={card.href} className="bento-card-link">
                  <span className="bento-index mono">{card.index}</span>
                  <h2 className="bento-title">{card.title}</h2>
                  <BentoArtwork kind={card.kind} />
                </Link>
              </SpotlightCard>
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

import Link from "next/link";
import { SystemStatus } from "@/components/SystemStatus";

const FOUNDATION_TRACK = [
  {
    phase: "Phase 2A",
    title: "Curriculum Data & Interactive Binary Search Demo",
    description:
      "9-table B.Tech CSE foundation with synthetic local demo lessons for Linear Search and Binary Search.",
    state: "Active",
  },
  {
    phase: "Phase 2B",
    title: "Accounts & Saved Student Progress",
    description:
      "Real authentication, server-graded practice checks, and persistent per-student progress.",
    state: "Planned",
  },
  {
    phase: "Phase 4",
    title: "PRAXIS LIVE (Python First)",
    description:
      "Isolated Linux execution worker, safe bounded tracing, and golden-trace verification.",
    state: "Planned",
  },
  {
    phase: "Phase 5–6",
    title: "Assess, Revise & Grounded AI Tutor",
    description:
      "Mock exams, spaced repetition, and context-aware tutoring with indirect prompt-injection defenses.",
    state: "Planned",
  },
] as const;

export default function HomePage() {
  return (
    <div className="page-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand-mark">
            PRAXIS
          </Link>
          <nav className="site-nav" aria-label="Primary">
            <a href="#main-content" className="nav-link">
              Overview
            </a>
            <Link href="/learn" className="nav-link">
              Demo Lesson
            </Link>
            <a href="#roadmap" className="nav-link">
              Roadmap
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="main-content">
        <div className="hero-layout">
          <section aria-labelledby="hero-heading">
            <p className="eyebrow">
              B.Tech CSE · Interactive Learning Environment
            </p>
            <h1 id="hero-heading" className="hero-title">
              Understand the machine, not just the answer.
            </h1>
            <p className="hero-copy">
              PRAXIS turns computer science syllabus topics into interactive
              lessons combining clear theory, live algorithm visualizations,
              prediction prompts, and practice checks. Start with the synthetic
              Binary Search demonstration below.
            </p>
            <div className="hero-actions">
              <Link
                href="/learn/topics/binary-search"
                className="action-button action-primary"
              >
                Open Binary Search Demo →
              </Link>
              <Link href="/learn" className="action-button">
                Browse Semesters 1–8
              </Link>
            </div>
            <div className="hero-meta" aria-label="Stack summary">
              <span>Next.js · TypeScript</span>
              <span>FastAPI · Python 3.14</span>
              <span>PostgreSQL 18</span>
            </div>
          </section>

          <SystemStatus />
        </div>

        <section
          id="roadmap"
          className="track-section"
          aria-labelledby="roadmap-heading"
        >
          <p className="eyebrow">Product Sequence</p>
          <h2 id="roadmap-heading" className="section-title">
            Current Scope &amp; Next Milestones
          </h2>
          <ul className="track-list">
            {FOUNDATION_TRACK.map((item) => (
              <li key={item.phase} className="track-item">
                <span className="track-phase">{item.phase}</span>
                <div>
                  <div className="track-name">{item.title}</div>
                  <p className="track-desc">{item.description}</p>
                </div>
                <span className="track-state">{item.state}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span>
            PRAXIS · Local demonstration mode (no official syllabus loaded)
          </span>
          <span className="mono">OpenAPI-typed contracts</span>
        </div>
      </footer>
    </div>
  );
}

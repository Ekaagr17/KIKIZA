import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SystemStatus } from "@/components/SystemStatus";

const FOUNDATION_TRACK = [
  {
    phase: "Curriculum",
    title: "8-Semester B.Tech CSE Workspace",
    description:
      "Structured units, subtopics, prerequisites, KaTeX derivations, and sanitized Mermaid architecture diagrams.",
    state: "Live",
  },
  {
    phase: "Visualize",
    title: "11 Interactive CSE Concept Simulators",
    description:
      "Step through Search, Sorting, Stack/Queue/BST/Dijkstra, CPU Scheduling, TCP/Subnetting, Neural Perceptron, and Logic Gates.",
    state: "Live",
  },
  {
    phase: "PRAXIS LIVE",
    title: "Multi-Language Visual Stack & Heap Tracer",
    description:
      "Write and trace Python, C, and Java with live stack frames, heap references, dangling-pointer alerts, and isolated Docker sandboxes.",
    state: "Local Sandbox",
  },
  {
    phase: "Mastery & AI",
    title: "Practice, Assessments, SM-2 Revision & Grounded Tutor",
    description:
      "Server-graded MCQ, multi-select, and numerical questions, timed exams, spaced-repetition flashcards, XP dashboard, and grounded tutoring.",
    state: "Live",
  },
] as const;

const STUDIO_PILLARS = [
  {
    kicker: "01 · Learn",
    title: "Structured Concept Notes",
    copy: "Clear markdown lessons paired with inline and display KaTeX math and safe Mermaid diagrams.",
    href: "/learn",
    cta: "Browse semesters",
  },
  {
    kicker: "02 · Visualize",
    title: "Interactive Simulators",
    copy: "Manipulate inputs live across algorithms, operating systems, networking, AI, and digital logic.",
    href: "/learn/topics/binary-search",
    cta: "Try Binary Search",
  },
  {
    kicker: "03 · Practice",
    title: "Multi-Type Problem Sets",
    copy: "Server-verified MCQ, multi-select, and numerical checks with zero answer-key leakage.",
    href: "/practice",
    cta: "Open Practice Hub",
  },
  {
    kicker: "04 · Revise",
    title: "SM-2 & Mastery Dashboard",
    copy: "Track completion, streaks, XP, due flashcards, and timed assessments in one focused workspace.",
    href: "/dashboard",
    cta: "Open Dashboard",
  },
] as const;

export default function HomePage() {
  return (
    <div className="page-shell">
      <SiteHeader active="overview" />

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
              studios combining structured theory, 11 live algorithm &amp;
              systems visualizers, multi-language memory tracing, server-graded
              practice, and grounded Socratic tutoring.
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
              <Link href="/practice" className="action-button">
                Practice Hub
              </Link>
            </div>
            <div className="hero-meta" aria-label="Stack summary">
              <span>Next.js · TypeScript</span>
              <span>FastAPI · Python 3.14</span>
              <span>PostgreSQL 18</span>
              <span>Docker Sandbox</span>
            </div>
          </section>

          <SystemStatus />
        </div>

        <section className="pillar-section" aria-label="Learning pillars">
          <div className="pillar-grid">
            {STUDIO_PILLARS.map((pillar) => (
              <Link
                key={pillar.kicker}
                href={pillar.href}
                className="pillar-card"
              >
                <span className="pillar-kicker mono">{pillar.kicker}</span>
                <h2 className="pillar-title">{pillar.title}</h2>
                <p className="pillar-copy">{pillar.copy}</p>
                <span className="pillar-cta">{pillar.cta} →</span>
              </Link>
            ))}
          </div>
        </section>

        <section
          id="roadmap"
          className="track-section"
          aria-labelledby="roadmap-heading"
        >
          <p className="eyebrow">Platform Architecture</p>
          <h2 id="roadmap-heading" className="section-title">
            Capabilities &amp; Learning Modules
          </h2>
          <ul className="track-list">
            {FOUNDATION_TRACK.map((item) => (
              <li key={item.phase} className="track-item">
                <span className="track-phase">{item.phase}</span>
                <div>
                  <div className="track-name">{item.title}</div>
                  <p className="track-desc">{item.description}</p>
                </div>
                <span className="track-state track-state-live">
                  {item.state}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span>
            PRAXIS · Interactive B.Tech CSE Studio (synthetic local demo mode)
          </span>
          <span className="mono">OpenAPI-typed contracts</span>
        </div>
      </footer>
    </div>
  );
}

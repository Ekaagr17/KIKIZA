import { SystemStatus } from "@/components/SystemStatus";

const FOUNDATION_TRACK = [
  {
    phase: "Phase 2A",
    title: "Curriculum Engine",
    description:
      "Versioned multi-university schema, prerequisite DAG, and verified sample course.",
    state: "Planned",
  },
  {
    phase: "Phase 2B",
    title: "Identity & Tenant Isolation",
    description:
      "Role-scoped authentication, fail-closed institution boundaries, and negative tests.",
    state: "Planned",
  },
  {
    phase: "Phase 3",
    title: "Learning Workspace & 2D Visualizations",
    description:
      "Calm study environment paired with deterministic D3/SVG concept simulations.",
    state: "Planned",
  },
  {
    phase: "Phase 4",
    title: "PRAXIS LIVE (Python First)",
    description:
      "Isolated Linux execution worker, safe bounded tracing, and golden-trace verification.",
    state: "Planned",
  },
] as const;

export default function HomePage() {
  return (
    <div className="page-shell">
      <header className="site-header">
        <div className="header-inner">
          <span className="brand-mark">PRAXIS</span>
          <nav className="site-nav" aria-label="Primary">
            <a href="#main-content" className="nav-link">
              Overview
            </a>
            <a href="#roadmap" className="nav-link">
              Roadmap
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="main-content">
        <div className="hero-layout">
          <section aria-labelledby="hero-heading">
            <p className="eyebrow">Milestone 1C · Platform Skeleton</p>
            <h1 id="hero-heading" className="hero-title">
              Understand the machine, not just the answer.
            </h1>
            <p className="hero-copy">
              PRAXIS is a curriculum-aware interactive computer science learning
              platform grounded in versioned syllabi, deterministic simulations,
              and isolated code execution tracing. This shell verifies
              environment parity before feature modules begin.
            </p>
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
          <p className="eyebrow">Upcoming Sequence</p>
          <h2 id="roadmap-heading" className="section-title">
            What Follows Environment Parity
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
            PRAXIS Foundation Shell · No student data or curriculum loaded
          </span>
          <span className="mono">OpenAPI-typed contracts</span>
        </div>
      </footer>
    </div>
  );
}

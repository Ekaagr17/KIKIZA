import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="page-shell">
      <SiteHeader />

      <main
        id="main-content"
        className="main-content"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: "1rem",
          paddingTop: "4rem",
          paddingBottom: "5rem",
        }}
      >
        <span
          className="mono"
          style={{
            padding: "4px 10px",
            background: "var(--accent-volt)",
            color: "#090a10",
            border: "2px solid #000000",
            boxShadow: "3px 3px 0 #000000",
            fontWeight: 700,
            fontSize: "0.85rem",
          }}
          data-num="true"
        >
          404
        </span>
        <h1 className="page-title" style={{ margin: 0 }}>
          Page not found
        </h1>
        <p className="muted-note" style={{ margin: 0, maxWidth: "46ch" }}>
          This route does not exist in the curriculum deck. Jump back to the
          homepage, browse semesters, or open the visualizer studio.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginTop: "0.5rem",
          }}
        >
          <Link href="/" className="action-button action-primary">
            Home
          </Link>
          <Link href="/learn" className="action-button">
            Curriculum
          </Link>
          <Link href="/visualize" className="action-button">
            Visualizer
          </Link>
        </div>
      </main>
    </div>
  );
}

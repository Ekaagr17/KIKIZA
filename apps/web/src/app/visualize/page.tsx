import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { StandaloneVisualizerLab } from "@/components/visualizers/StandaloneVisualizerLab";

export const metadata: Metadata = {
  title: "Visualizer Lab — KIKIZA",
  description:
    "Interactive B.Tech CSE visualizers organized across algorithms, data structures, systems, networks, security, math, and databases.",
};

export default function VisualizePage() {
  return (
    <div className="page-shell">
      <SiteHeader active="visualize" />

      <main id="main-content" className="main-content main-wide">
        <header style={{ marginBottom: "1.25rem" }}>
          <h1 className="page-title">Visualizer Lab</h1>
        </header>

        <StandaloneVisualizerLab />
      </main>
    </div>
  );
}

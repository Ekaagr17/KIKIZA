import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { StandaloneVisualizerLab } from "@/components/visualizers/StandaloneVisualizerLab";
import { DEFAULT_OG_IMAGES, SITE_NAME, SITE_URL } from "@/lib/seo";

const VIZ_TITLE = "Interactive CS Visualizer Studio";
const VIZ_DESC =
  "Step through sorting, graphs, dynamic programming, Huffman trees, CPU pipelines, OS concurrency, networks, and physics derivations live.";

export const metadata: Metadata = {
  title: VIZ_TITLE,
  description: VIZ_DESC,
  alternates: { canonical: "/visualize" },
  openGraph: {
    title: `${VIZ_TITLE} | ${SITE_NAME}`,
    description: VIZ_DESC,
    url: `${SITE_URL}/visualize`,
    type: "website",
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${VIZ_TITLE} | ${SITE_NAME}`,
    description: VIZ_DESC,
    images: [DEFAULT_OG_IMAGES[0]!.url],
  },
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

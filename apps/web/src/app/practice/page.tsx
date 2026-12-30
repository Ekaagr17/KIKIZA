import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { PracticeHub } from "@/components/practice/PracticeHub";
import { DEFAULT_OG_IMAGES, SITE_NAME, SITE_URL } from "@/lib/seo";

const PRACTICE_TITLE = "CS Practice Questions and Mistake Bank";
const PRACTICE_DESC =
  "Drill B.Tech CS practice questions by semester, subject, and difficulty with instant feedback and an automatic Mistake Bank.";

export const metadata: Metadata = {
  title: PRACTICE_TITLE,
  description: PRACTICE_DESC,
  alternates: { canonical: "/practice" },
  openGraph: {
    title: `${PRACTICE_TITLE} | ${SITE_NAME}`,
    description: PRACTICE_DESC,
    url: `${SITE_URL}/practice`,
    type: "website",
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${PRACTICE_TITLE} | ${SITE_NAME}`,
    description: PRACTICE_DESC,
    images: [DEFAULT_OG_IMAGES[0]!.url],
  },
};

export default function PracticePage() {
  return (
    <div className="page-shell">
      <SiteHeader active="practice" />

      <main id="main-content" className="main-content main-wide">
        <header style={{ marginBottom: "1.5rem" }}>
          <h1 className="page-title">Practice</h1>
        </header>

        <PracticeHub />
      </main>
    </div>
  );
}

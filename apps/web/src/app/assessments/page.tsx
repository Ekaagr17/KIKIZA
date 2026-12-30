import type { Metadata } from "next";
import { AssessmentsHub } from "@/components/assessments/AssessmentsHub";
import { SiteHeader } from "@/components/SiteHeader";
import { DEFAULT_OG_IMAGES, SITE_NAME, SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";

const ASSESS_TITLE = "Timed CS Assessments";
const ASSESS_DESC =
  "Test exam readiness with timed B.Tech CS quizzes, instant grading, and topic-level breakdowns.";

export const metadata: Metadata = {
  title: ASSESS_TITLE,
  description: ASSESS_DESC,
  alternates: { canonical: "/assessments" },
  openGraph: {
    title: `${ASSESS_TITLE} | ${SITE_NAME}`,
    description: ASSESS_DESC,
    url: `${SITE_URL}/assessments`,
    type: "website",
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${ASSESS_TITLE} | ${SITE_NAME}`,
    description: ASSESS_DESC,
    images: [DEFAULT_OG_IMAGES[0]!.url],
  },
};

export default function AssessmentsPage() {
  return (
    <div className="page-shell">
      <SiteHeader active="assessments" />
      <main id="main-content" className="main-content">
        <AssessmentsHub />
      </main>
    </div>
  );
}

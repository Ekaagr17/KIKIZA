import type { Metadata } from "next";
import { DemoBanner } from "@/components/DemoBanner";
import { SiteHeader } from "@/components/SiteHeader";
import { PracticeHub } from "@/components/practice/PracticeHub";

export const metadata: Metadata = {
  title: "Practice Hub — PRAXIS",
  description:
    "Filterable MCQ Question Bank, personal Mistake Bank, and graded attempt history across synthetic demonstration semesters.",
};

export default function PracticePage() {
  return (
    <div className="page-shell">
      <SiteHeader active="practice" />

      <DemoBanner />

      <main id="main-content" className="main-content main-wide">
        <section className="page-intro">
          <p className="eyebrow">Practice · Question Bank &amp; Mistake Bank</p>
          <h1 className="page-title">Sharpen recall through active practice</h1>
          <p className="hero-copy">
            Filter questions by difficulty or topic across Semesters 1–8. Every
            answer is graded server-side; signed-in students automatically track
            wrong answers in their Mistake Bank and earn XP.
          </p>
        </section>

        <PracticeHub />
      </main>
    </div>
  );
}

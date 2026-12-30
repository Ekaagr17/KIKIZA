import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { PracticeHub } from "@/components/practice/PracticeHub";

export const metadata: Metadata = {
  title: "Practice — KIKIZA",
  description:
    "Practice B.Tech CSE questions organized by semester and subject, with Mistake Bank and attempt history.",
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

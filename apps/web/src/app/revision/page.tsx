import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { RevisionWorkspace } from "@/components/revision/RevisionWorkspace";

export const metadata: Metadata = {
  title: "Revision Queue (SM-2) · KIKIZA",
  description:
    "Review shared published curriculum cards and personal flashcards scheduled with SM-2 spaced repetition.",
};

export default function RevisionPage() {
  return (
    <div className="page-shell">
      <SiteHeader active="revision" />
      <main id="main-content" className="main-content main-wide">
        <RevisionWorkspace />
      </main>
    </div>
  );
}

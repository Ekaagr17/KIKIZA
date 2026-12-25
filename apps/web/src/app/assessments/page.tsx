import { AssessmentsHub } from "@/components/assessments/AssessmentsHub";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";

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

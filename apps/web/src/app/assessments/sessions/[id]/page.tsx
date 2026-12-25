import { AssessmentSessionView } from "@/components/assessments/AssessmentSessionView";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";

export default async function AssessmentSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="page-shell">
      <SiteHeader active="assessments" />
      <main id="main-content" className="main-content">
        <AssessmentSessionView key={id} sessionId={id} />
      </main>
    </div>
  );
}

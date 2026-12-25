import { AssessmentDetailView } from "@/components/assessments/AssessmentDetailView";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";

export default async function AssessmentDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <div className="page-shell">
      <SiteHeader active="assessments" />
      <main id="main-content" className="main-content">
        <AssessmentDetailView key={slug} slug={slug} />
      </main>
    </div>
  );
}

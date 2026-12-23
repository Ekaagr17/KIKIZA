import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { SiteHeader } from "@/components/SiteHeader";
import { TopicWorkspace } from "@/components/TopicWorkspace";
import { fetchTopicDetail, fetchTopicQuestions } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function TopicPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let topic;
  let questions;
  try {
    [topic, questions] = await Promise.all([
      fetchTopicDetail(slug),
      fetchTopicQuestions(slug),
    ]);
  } catch {
    notFound();
  }

  return (
    <div className="page-shell">
      <SiteHeader active="learn" />

      <DemoBanner />

      <main id="main-content" className="main-content main-wide">
        <TopicWorkspace topic={topic} questions={questions.items} />
      </main>
    </div>
  );
}

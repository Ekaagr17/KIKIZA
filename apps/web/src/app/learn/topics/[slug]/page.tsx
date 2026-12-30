import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { SiteHeader } from "@/components/SiteHeader";
import { TopicWorkspace } from "@/components/TopicWorkspace";
import {
  fetchSubjectDetail,
  fetchTopicDetail,
  fetchTopicQuestions,
} from "@/lib/api";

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

  let unitTopics: Array<{ slug: string; title: string }> = [];
  try {
    const subject = await fetchSubjectDetail(topic.subject_slug);
    const currentUnit = subject.units.find(
      (u) => u.unit_number === topic.unit_number,
    );
    if (currentUnit) {
      unitTopics = currentUnit.topics.flatMap((t) =>
        (t.subtopics?.length ?? 0) > 0
          ? (t.subtopics ?? []).map((s) => ({ slug: s.slug, title: s.title }))
          : [{ slug: t.slug, title: t.title }],
      );
    }
  } catch {
    // Non-fatal: topic workspace still renders cleanly without sibling drawer items.
  }

  return (
    <div className="page-shell">
      <SiteHeader active="learn" />

      <DemoBanner />

      <main id="main-content" className="main-content main-wide">
        <TopicWorkspace
          topic={topic}
          questions={questions.items}
          unitTopics={unitTopics}
        />
      </main>
    </div>
  );
}

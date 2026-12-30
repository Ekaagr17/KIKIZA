import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { JsonLd } from "@/components/JsonLd";
import { SiteHeader } from "@/components/SiteHeader";
import { TopicWorkspace } from "@/components/TopicWorkspace";
import {
  fetchSubjectDetail,
  fetchTopicDetail,
  fetchTopicQuestions,
} from "@/lib/api";
import {
  clampDescription,
  clampTitle,
  DEFAULT_OG_IMAGES,
  SITE_NAME,
  SITE_URL,
} from "@/lib/seo";
import { extractCleanSummary } from "@/lib/text-summary";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const topic = await fetchTopicDetail(slug);
    const title = clampTitle(`${topic.title}: ${topic.subject_title}`);
    const clean =
      extractCleanSummary(topic.summary, 152) ||
      `Learn ${topic.title} in ${topic.subject_title} with structured notes, diagrams, interactive visualizers, and browser code tracing.`;
    const description = clampDescription(clean);
    const url = `${SITE_URL}/learn/topics/${topic.slug}`;
    return {
      title,
      description,
      alternates: { canonical: `/learn/topics/${topic.slug}` },
      openGraph: {
        title: `${title} | ${SITE_NAME}`,
        description,
        url,
        type: "article",
        images: DEFAULT_OG_IMAGES,
      },
      twitter: {
        card: "summary_large_image",
        title: `${title} | ${SITE_NAME}`,
        description,
        images: [DEFAULT_OG_IMAGES[0]!.url],
      },
    };
  } catch {
    return {
      title: "Topic Not Found",
      robots: { index: false, follow: false },
    };
  }
}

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

  const topicUrl = `${SITE_URL}/learn/topics/${topic.slug}`;
  const topicSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LearningResource",
        name: topic.title,
        description: clampDescription(
          extractCleanSummary(topic.summary, 152) ||
            `${topic.title} lesson in ${topic.subject_title} with diagrams, visualizers, and practice.`,
        ),
        url: topicUrl,
        inLanguage: "en",
        isAccessibleForFree: true,
        educationalLevel: "Undergraduate",
        learningResourceType: "Interactive Lesson",
        provider: {
          "@type": "Organization",
          name: SITE_NAME,
          url: `${SITE_URL}/`,
        },
        isPartOf: {
          "@type": "Course",
          name: topic.subject_title,
          url: `${SITE_URL}/learn/subjects/${topic.subject_slug}`,
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: `${SITE_URL}/`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Curriculum",
            item: `${SITE_URL}/learn`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: topic.subject_title,
            item: `${SITE_URL}/learn/subjects/${topic.subject_slug}`,
          },
          {
            "@type": "ListItem",
            position: 4,
            name: topic.title,
            item: topicUrl,
          },
        ],
      },
    ],
  };

  return (
    <div className="page-shell">
      <JsonLd data={topicSchema} />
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

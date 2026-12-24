import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchProgressSummary, fetchSubjectDetail } from "@/lib/api";
import {
  ARCHETYPE_LABELS,
  SUBJECT_KIND_LABELS,
} from "@/lib/curriculum-archetypes";

export const dynamic = "force-dynamic";

export default async function SubjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let subject;
  try {
    subject = await fetchSubjectDetail(slug);
  } catch {
    notFound();
  }

  const statusBySlug: Record<string, "completed" | "in_progress"> = {};
  let hasAccountProgress = false;
  const cookieHeader = (await cookies()).toString();
  if (cookieHeader) {
    try {
      const progress = await fetchProgressSummary({ cookieHeader });
      hasAccountProgress = true;
      for (const item of progress.items) {
        if (item.status === "completed" || item.status === "in_progress") {
          statusBySlug[item.topic_slug] = item.status;
        }
      }
    } catch {
      // Unauthenticated visitor — render public subject view only.
    }
  }

  const prereqs = subject.prerequisites ?? [];
  const requiredPrereqs = prereqs.filter((p) => p.relation_type === "required");
  const recommendedPrereqs = prereqs.filter(
    (p) => p.relation_type === "recommended",
  );
  const kindLabel =
    SUBJECT_KIND_LABELS[subject.subject_kind] ?? subject.subject_kind;

  return (
    <div className="page-shell">
      <SiteHeader active="learn" />

      <DemoBanner />

      <main id="main-content" className="main-content">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/learn">Semesters</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/learn#semester-${subject.semester_number}`}>
            {subject.semester_title}
          </Link>
          <span aria-hidden="true">/</span>
          <span>{subject.code}</span>
        </nav>

        <section className="page-intro">
          <div className="subject-header-pills">
            <span className="eyebrow">
              {subject.code} · {subject.semester_title}
            </span>
            <span className="meta-pill meta-pill-kind">{kindLabel}</span>
            {subject.is_demo && (
              <span className="meta-pill meta-pill-demo">Synthetic Demo</span>
            )}
          </div>
          <h1 className="page-title">{subject.title}</h1>
          {subject.summary && <p className="hero-copy">{subject.summary}</p>}
        </section>

        {prereqs.length > 0 && (
          <section
            className="subject-prereq-panel"
            aria-labelledby="subject-prereqs-heading"
          >
            <h2 id="subject-prereqs-heading" className="prereq-panel-title">
              Subject prerequisites
            </h2>
            <div className="prereq-groups">
              {requiredPrereqs.length > 0 && (
                <div className="prereq-group">
                  <span className="prereq-kind prereq-required">Required</span>
                  <ul className="prereq-chip-list">
                    {requiredPrereqs.map((pre) => (
                      <li key={pre.subject_id}>
                        <Link
                          href={`/learn/subjects/${pre.slug}`}
                          className="prereq-link-chip"
                        >
                          <span className="mono">{pre.code}</span> {pre.title} →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {recommendedPrereqs.length > 0 && (
                <div className="prereq-group">
                  <span className="prereq-kind prereq-recommended">
                    Recommended
                  </span>
                  <ul className="prereq-chip-list">
                    {recommendedPrereqs.map((pre) => (
                      <li key={pre.subject_id}>
                        <Link
                          href={`/learn/subjects/${pre.slug}`}
                          className="prereq-link-chip"
                        >
                          <span className="mono">{pre.code}</span> {pre.title} →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

        <div className="unit-stack">
          {subject.units.map((unit) => {
            const unitCompleted = unit.topics.filter(
              (t) => statusBySlug[t.slug] === "completed",
            ).length;
            return (
              <section
                key={unit.id}
                className="unit-section"
                aria-labelledby={`unit-${unit.unit_number}`}
              >
                <div className="unit-header">
                  <div className="unit-header-top">
                    <p className="eyebrow">Unit {unit.unit_number}</p>
                    {hasAccountProgress && (
                      <span className="progress-chip mono">
                        {unitCompleted} / {unit.topics.length} completed
                      </span>
                    )}
                  </div>
                  <h2 id={`unit-${unit.unit_number}`} className="section-title">
                    {unit.title}
                  </h2>
                  {unit.summary && <p className="track-desc">{unit.summary}</p>}
                </div>

                <ol className="topic-list">
                  {unit.topics.map((topic, idx) => {
                    const topicStatus = statusBySlug[topic.slug];
                    const archetypeLabel =
                      ARCHETYPE_LABELS[topic.topic_archetype] ??
                      topic.topic_archetype;
                    const subtopics = topic.subtopics ?? [];
                    return (
                      <li key={topic.id} className="topic-row-wrap">
                        <div className="topic-row">
                          <span className="mono track-phase">
                            {unit.unit_number}.{idx + 1}
                          </span>
                          <div>
                            <Link
                              href={`/learn/topics/${topic.slug}`}
                              className="topic-link"
                            >
                              {topic.title} →
                            </Link>
                            {topic.summary && (
                              <p className="track-desc">{topic.summary}</p>
                            )}
                            <div className="topic-tags-line">
                              <span className="meta-pill meta-pill-subtle">
                                {archetypeLabel}
                              </span>
                              {topicStatus && (
                                <span
                                  className={`status-tag status-tag-${topicStatus}`}
                                >
                                  {topicStatus.replace("_", " ")}
                                </span>
                              )}
                            </div>
                            {(topic.prerequisite_slugs?.length ?? 0) > 0 && (
                              <p className="prereq-hint">
                                Builds on:{" "}
                                {(topic.prerequisite_slugs ?? []).join(", ")}
                              </p>
                            )}
                          </div>
                          <span className="mono track-state">
                            {topic.estimated_minutes
                              ? `${topic.estimated_minutes} min`
                              : topic.difficulty}
                          </span>
                        </div>

                        {subtopics.length > 0 && (
                          <ol
                            className="subtopic-list"
                            aria-label={`Subtopics of ${topic.title}`}
                          >
                            {subtopics.map((sub, sIdx) => {
                              const subStatus = statusBySlug[sub.slug];
                              return (
                                <li key={sub.id} className="subtopic-row">
                                  <span className="mono subtopic-num">
                                    {unit.unit_number}.{idx + 1}.{sIdx + 1}
                                  </span>
                                  <div className="subtopic-body">
                                    <Link
                                      href={`/learn/topics/${sub.slug}`}
                                      className="subtopic-link"
                                    >
                                      {sub.title} →
                                    </Link>
                                    {subStatus && (
                                      <span
                                        className={`status-tag status-tag-${subStatus}`}
                                      >
                                        {subStatus.replace("_", " ")}
                                      </span>
                                    )}
                                  </div>
                                  <span className="mono subtopic-meta">
                                    {sub.estimated_minutes
                                      ? `${sub.estimated_minutes} min`
                                      : ARCHETYPE_LABELS[sub.topic_archetype]}
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}

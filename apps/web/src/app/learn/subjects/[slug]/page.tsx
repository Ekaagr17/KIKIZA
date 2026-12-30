import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import {
  ComicIndexTag,
  ElementalTypePill,
  HudMeterBar,
  resolveSubjectType,
} from "@/components/pokedex/PokedexPrimitives";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchProgressSummary, fetchSubjectDetail } from "@/lib/api";
import { extractCleanSummary } from "@/lib/text-summary";
import {
  ARCHETYPE_LABELS,
  SUBJECT_KIND_LABELS,
} from "@/lib/curriculum-archetypes";
import styles from "./SubjectSyllabus.module.css";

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

      <main id="main-content" className="main-content main-wide">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/learn">Semesters</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/learn#semester-${subject.semester_number}`}>
            {subject.semester_title}
          </Link>
          <span aria-hidden="true">/</span>
          <span>{subject.code}</span>
        </nav>

        <section className={styles.intro}>
          <div className={styles.metaRow}>
            <span className={styles.codeBadge}>{subject.code}</span>
            <ElementalTypePill
              type={resolveSubjectType(subject.code, subject.title)}
            />
            <span className={styles.kindBadge}>{subject.semester_title}</span>
            <span className={styles.kindBadge}>{kindLabel}</span>
            <span className={styles.kindBadge} data-num="true">
              {subject.units.length}{" "}
              {subject.units.length === 1 ? "unit" : "units"}
            </span>
          </div>
          <h1 className="page-title" style={{ margin: 0 }}>
            {subject.title}
          </h1>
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
                          <span className="mono">{pre.code}</span> {pre.title}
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
                          <span className="mono">{pre.code}</span> {pre.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

        <ol className={styles.unitGrid} aria-label="Course units">
          {subject.units.map((unit) => {
            // Collect individual topics (subtopics when populated, else root topics)
            const allTopics = unit.topics.flatMap((t) =>
              (t.subtopics?.length ?? 0) > 0 ? (t.subtopics ?? []) : [t],
            );
            const totalCount = allTopics.length;
            const completedCount = unit.topics.filter(
              (t) => statusBySlug[t.slug] === "completed",
            ).length;
            const pct =
              totalCount > 0
                ? Math.min(100, Math.round((completedCount / totalCount) * 100))
                : 0;
            const unitHref = `/learn/subjects/${subject.slug}/units/${unit.unit_number}`;
            const firstArchetype = unit.topics[0]
              ? (ARCHETYPE_LABELS[unit.topics[0].topic_archetype] ??
                unit.topics[0].topic_archetype)
              : null;

            return (
              <li key={unit.id} className={styles.unitCard}>
                <Link href={unitHref} className={styles.unitLink}>
                  <div className={styles.unitTop}>
                    <span className={styles.unitNum}>
                      <ComicIndexTag value={unit.unit_number} tone="crimson" />
                      <span>Unit {unit.unit_number}</span>
                    </span>
                    <span className={styles.unitCount} data-num="true">
                      {hasAccountProgress
                        ? `${completedCount} / ${totalCount}`
                        : `${totalCount} ${totalCount === 1 ? "topic" : "topics"}`}
                    </span>
                  </div>

                  <h2 className={styles.unitTitle}>{unit.title}</h2>
                  {(() => {
                    const clean = extractCleanSummary(unit.summary, 118);
                    return clean ? (
                      <p className={styles.unitSummary}>{clean}</p>
                    ) : null;
                  })()}

                  <div className={styles.unitFoot}>
                    <span className={styles.openLabel}>
                      {firstArchetype ? firstArchetype : "Open unit"}
                    </span>
                    {hasAccountProgress && (
                      <div style={{ flex: 1, maxWidth: "150px" }}>
                        <HudMeterBar
                          pct={pct}
                          label={`${completedCount} of ${totalCount} completed`}
                        />
                      </div>
                    )}
                  </div>
                </Link>

                {/* Keep direct topic links accessible for E2E & quick jump */}
                {unit.topics.length > 0 && (
                  <div className={styles.topicQuickList}>
                    {unit.topics.flatMap((t) => {
                      const items =
                        (t.subtopics?.length ?? 0) > 0
                          ? [t, ...(t.subtopics ?? [])]
                          : [t];
                      return items.slice(0, 3).map((item) => (
                        <Link
                          key={item.id}
                          href={`/learn/topics/${item.slug}`}
                          className={styles.topicQuickLink}
                        >
                          {item.title}
                        </Link>
                      ));
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}

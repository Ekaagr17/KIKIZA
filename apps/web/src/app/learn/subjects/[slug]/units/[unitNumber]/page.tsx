import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { MathText } from "@/components/MathText";
import {
  ComicIndexTag,
  ElementalTypePill,
  resolveSubjectType,
} from "@/components/pokedex/PokedexPrimitives";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchProgressSummary, fetchSubjectDetail } from "@/lib/api";
import { extractCleanSummary } from "@/lib/text-summary";
import styles from "../../SubjectSyllabus.module.css";

export const dynamic = "force-dynamic";

export default async function UnitTopicsPage({
  params,
}: {
  params: Promise<{ slug: string; unitNumber: string }>;
}) {
  const { slug, unitNumber } = await params;
  const parsedNum = Number.parseInt(unitNumber, 10);
  if (Number.isNaN(parsedNum)) notFound();

  let subject;
  try {
    subject = await fetchSubjectDetail(slug);
  } catch {
    notFound();
  }

  const unitIdx = subject.units.findIndex((u) => u.unit_number === parsedNum);
  if (unitIdx < 0) notFound();
  const unit = subject.units[unitIdx]!;
  const prevUnit = unitIdx > 0 ? subject.units[unitIdx - 1] : null;
  const nextUnit =
    unitIdx < subject.units.length - 1 ? subject.units[unitIdx + 1] : null;

  const statusBySlug: Record<string, "completed" | "in_progress"> = {};
  const cookieHeader = (await cookies()).toString();
  if (cookieHeader) {
    try {
      const progress = await fetchProgressSummary({ cookieHeader });
      for (const item of progress.items) {
        if (item.status === "completed" || item.status === "in_progress") {
          statusBySlug[item.topic_slug] = item.status;
        }
      }
    } catch {
      // Signed out — render public unit view only.
    }
  }

  const rootTopic = unit.topics[0] ?? null;
  const granularTopics = unit.topics.flatMap((t) =>
    (t.subtopics?.length ?? 0) > 0 ? [t, ...(t.subtopics ?? [])] : [t],
  );
  const cleanUnitSummary = extractCleanSummary(unit.summary, 160);

  return (
    <div className="page-shell">
      <SiteHeader active="learn" />

      <DemoBanner />

      <main id="main-content" className="main-content main-wide">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/learn">Semesters</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/learn#semester-${subject.semester_number}`}>
            Sem {subject.semester_number}
          </Link>
          <span aria-hidden="true">/</span>
          <Link href={`/learn/subjects/${subject.slug}`}>{subject.code}</Link>
          <span aria-hidden="true">/</span>
          <span>Unit {unit.unit_number}</span>
        </nav>

        <section className={styles.intro}>
          <div className={styles.metaRow}>
            <span className={styles.codeBadge} data-num="true">
              Unit {unit.unit_number}
            </span>
            <ElementalTypePill
              type={resolveSubjectType(subject.code, subject.title)}
            />
            <span className={styles.kindBadge}>{subject.title}</span>
          </div>
          <h1 className="page-title" style={{ margin: 0 }}>
            {unit.title}
          </h1>
          {cleanUnitSummary && <p className="hero-copy">{cleanUnitSummary}</p>}
          {rootTopic && (rootTopic.subtopics?.length ?? 0) > 0 && (
            <div>
              <Link
                href={`/learn/topics/${rootTopic.slug}`}
                className="action-button"
              >
                Open unit overview
              </Link>
            </div>
          )}
        </section>

        <ol
          className={styles.topicCards}
          aria-label={`Unit ${unit.unit_number} topics`}
        >
          {granularTopics.map((topic, idx) => {
            const status = statusBySlug[topic.slug];
            const summary = extractCleanSummary(topic.summary, 112);
            return (
              <li key={topic.id}>
                <Link
                  href={`/learn/topics/${topic.slug}`}
                  className={styles.topicCardLink}
                >
                  <span className={styles.topicIndex}>
                    <ComicIndexTag value={idx + 1} tone="volt" />
                  </span>
                  <div className={styles.topicInfo}>
                    <h2 className={styles.topicCardTitle}>
                      <MathText text={topic.title} />
                    </h2>
                    {summary && (
                      <p className={styles.topicCardSummary}>{summary}</p>
                    )}
                  </div>
                  <div className={styles.topicMetaCol}>
                    {status === "completed" ? (
                      <span className={styles.doneTick}>Completed</span>
                    ) : (
                      <span className={styles.cardArrow} aria-hidden="true">
                        →
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>

        <nav className={styles.unitPager} aria-label="Unit navigation">
          {prevUnit ? (
            <Link
              href={`/learn/subjects/${subject.slug}/units/${prevUnit.unit_number}`}
              className="action-button"
            >
              Unit {prevUnit.unit_number}
            </Link>
          ) : (
            <Link
              href={`/learn/subjects/${subject.slug}`}
              className="action-button"
            >
              All units
            </Link>
          )}
          {nextUnit ? (
            <Link
              href={`/learn/subjects/${subject.slug}/units/${nextUnit.unit_number}`}
              className="action-button action-primary"
            >
              Unit {nextUnit.unit_number}
            </Link>
          ) : (
            <Link
              href={`/learn/subjects/${subject.slug}`}
              className="action-button"
            >
              Back to subject
            </Link>
          )}
        </nav>
      </main>
    </div>
  );
}

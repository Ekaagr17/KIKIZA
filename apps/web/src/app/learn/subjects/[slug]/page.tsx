import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { fetchSubjectDetail } from "@/lib/api";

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

  return (
    <div className="page-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand-mark">
            PRAXIS
          </Link>
          <nav className="site-nav" aria-label="Primary">
            <Link href="/" className="nav-link">
              Overview
            </Link>
            <Link href="/learn" className="nav-link nav-active">
              Semesters
            </Link>
          </nav>
        </div>
      </header>

      <DemoBanner />

      <main id="main-content" className="main-content">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/learn">Semesters</Link>
          <span aria-hidden="true">/</span>
          <span>{subject.semester_title}</span>
        </nav>

        <section className="page-intro">
          <p className="eyebrow">
            {subject.code} · {subject.semester_title}
          </p>
          <h1 className="page-title">{subject.title}</h1>
          {subject.summary && <p className="hero-copy">{subject.summary}</p>}
        </section>

        <div className="unit-stack">
          {subject.units.map((unit) => (
            <section
              key={unit.id}
              className="unit-section"
              aria-labelledby={`unit-${unit.unit_number}`}
            >
              <div className="unit-header">
                <p className="eyebrow">Unit {unit.unit_number}</p>
                <h2 id={`unit-${unit.unit_number}`} className="section-title">
                  {unit.title}
                </h2>
                {unit.summary && <p className="track-desc">{unit.summary}</p>}
              </div>
              <ol className="topic-list">
                {unit.topics.map((topic, idx) => (
                  <li key={topic.id} className="topic-row">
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
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}

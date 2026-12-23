import Link from "next/link";
import type { SubjectSummary } from "@praxis/contracts";
import { DemoBanner } from "@/components/DemoBanner";
import { fetchSemesters, fetchSemesterSubjects } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function LearnIndexPage() {
  let error: string | null = null;
  let semestersData = null;
  const subjectsBySemester: Record<string, SubjectSummary[]> = {};

  try {
    semestersData = await fetchSemesters();
    for (const sem of semestersData.items) {
      if (sem.subject_count > 0) {
        const res = await fetchSemesterSubjects(sem.id);
        subjectsBySemester[sem.id] = res.items;
      }
    }
  } catch (err) {
    error =
      err instanceof Error
        ? err.message
        : "Unable to load curriculum from API.";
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
        <section className="page-intro">
          <p className="eyebrow">B.Tech CSE · Semesters 1–8</p>
          <h1 className="page-title">Choose a semester to begin</h1>
          <p className="hero-copy">
            Open the Semester 1 demonstration subject to explore Linear Search
            and the interactive Binary Search learning environment. Later
            semesters remain intentionally empty until authorized curriculum
            data is cleared.
          </p>
        </section>

        {error && (
          <div className="status-body status-error" role="alert">
            <p className="error-label">
              Unable to load demonstration curriculum
            </p>
            <p className="muted-note">
              {error} — confirm PostgreSQL 18 and FastAPI are running and
              seeded.
            </p>
          </div>
        )}

        {semestersData && semestersData.items.length === 0 && !error && (
          <div className="status-body">
            <p className="muted-note">
              No curriculum seeded yet. Run{" "}
              <code className="inline-code">npm run db:seed:demo</code> to load
              the synthetic demonstration lesson.
            </p>
          </div>
        )}

        {semestersData && semestersData.items.length > 0 && (
          <ol className="semester-list">
            {semestersData.items.map((sem) => {
              const subjects = subjectsBySemester[sem.id] ?? [];
              const hasContent = subjects.length > 0;
              return (
                <li
                  key={sem.id}
                  className={
                    hasContent ? "semester-row semester-active" : "semester-row"
                  }
                >
                  <span className="semester-num mono">
                    {String(sem.semester_number).padStart(2, "0")}
                  </span>
                  <div className="semester-body">
                    <div className="semester-heading-line">
                      <h2 className="semester-title">{sem.title}</h2>
                      <span className="track-state">
                        {hasContent
                          ? `${sem.subject_count} Demo Subject`
                          : "Planned"}
                      </span>
                    </div>
                    {sem.summary && <p className="track-desc">{sem.summary}</p>}
                    {hasContent && (
                      <ul className="subject-inline-list">
                        {subjects.map((subj) => (
                          <li key={subj.slug} className="subject-inline-item">
                            <div>
                              <span className="mono subject-code">
                                {subj.code}
                              </span>
                              <Link
                                href={`/learn/subjects/${subj.slug}`}
                                className="subject-link"
                              >
                                {subj.title} →
                              </Link>
                              {subj.summary && (
                                <p className="track-desc">{subj.summary}</p>
                              )}
                            </div>
                            <span className="mono subject-counts">
                              {subj.unit_count} unit · {subj.topic_count} topics
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </main>
    </div>
  );
}

import { cookies } from "next/headers";
import Link from "next/link";
import type { SpecializationSummary, SubjectSummary } from "@kikiza/contracts";
import { SiteHeader } from "@/components/SiteHeader";
import { SubjectCatalogFilter } from "@/components/SubjectCatalogFilter";
import {
  fetchProgressSummary,
  fetchSemesters,
  fetchSemesterSubjects,
  fetchSpecializations,
} from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function LearnIndexPage() {
  let error: string | null = null;
  let semestersData = null;
  let specializations: SpecializationSummary[] = [];
  const subjectsBySemester: Record<string, SubjectSummary[]> = {};
  const completedBySubject: Record<string, number> = {};
  let signedInTotalCompleted: number | null = null;
  let signedInTotalApproved: number | null = null;

  try {
    const [semRes, specRes] = await Promise.all([
      fetchSemesters(),
      fetchSpecializations().catch(() => ({ items: [], total: 0 })),
    ]);
    semestersData = semRes;
    specializations = specRes.items;
    const subjectLists = await Promise.all(
      semestersData.items
        .filter((sem) => sem.subject_count > 0)
        .map(async (sem) => ({
          id: sem.id,
          res: await fetchSemesterSubjects(sem.id),
        })),
    );
    for (const entry of subjectLists) {
      subjectsBySemester[entry.id] = entry.res.items;
    }

    const cookieHeader = (await cookies()).toString();
    if (cookieHeader) {
      try {
        const progress = await fetchProgressSummary({ cookieHeader });
        signedInTotalCompleted = progress.completed_topics;
        signedInTotalApproved = progress.total_approved_topics;
        for (const item of progress.items) {
          if (item.status === "completed") {
            completedBySubject[item.subject_slug] =
              (completedBySubject[item.subject_slug] ?? 0) + 1;
          }
        }
      } catch {
        // Signed out or expired session — show public curriculum without personal progress.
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
      <SiteHeader active="learn" />

      <main id="main-content" className="main-content main-wide">
        <section className="page-intro">
          <p className="eyebrow">B.Tech CSE · Semesters 1–8</p>
          <h1 className="page-title">Choose a semester to begin</h1>
          <p className="hero-copy">
            Explore structured theory, 24 interactive visualizers, and live
            Python, C, and Java tracing across core and specialization subjects.
          </p>
          {signedInTotalCompleted !== null &&
            signedInTotalApproved !== null && (
              <p className="curriculum-progress-banner">
                Account progress:{" "}
                <strong className="mono">
                  {signedInTotalCompleted} / {signedInTotalApproved}
                </strong>{" "}
                topics completed ·{" "}
                <Link href="/progress" className="inline-link">
                  Open dashboard →
                </Link>
              </p>
            )}
        </section>

        {error && (
          <div className="status-body status-error" role="alert">
            <p className="error-label">Unable to load curriculum</p>
            <p className="muted-note">
              {error} — confirm PostgreSQL 18 and FastAPI are running.
            </p>
          </div>
        )}

        {semestersData && semestersData.items.length === 0 && !error && (
          <div className="status-body">
            <p className="muted-note">
              No curriculum subjects are currently published.
            </p>
          </div>
        )}

        {semestersData && semestersData.items.length > 0 && (
          <SubjectCatalogFilter
            semesters={semestersData.items}
            specializations={specializations}
            subjectsBySemester={subjectsBySemester}
            completedBySubject={completedBySubject}
            showProgress={signedInTotalCompleted !== null}
          />
        )}
      </main>
    </div>
  );
}

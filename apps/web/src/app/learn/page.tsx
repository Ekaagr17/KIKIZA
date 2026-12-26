import { cookies } from "next/headers";
import Link from "next/link";
import type { SubjectSummary } from "@praxis/contracts";
import { DemoBanner } from "@/components/DemoBanner";
import { SiteHeader } from "@/components/SiteHeader";
import { SubjectCatalogFilter } from "@/components/SubjectCatalogFilter";
import {
  fetchProgressSummary,
  fetchSemesters,
  fetchSemesterSubjects,
} from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function LearnIndexPage() {
  let error: string | null = null;
  let semestersData = null;
  const subjectsBySemester: Record<string, SubjectSummary[]> = {};
  const completedBySubject: Record<string, number> = {};
  let signedInTotalCompleted: number | null = null;
  let signedInTotalApproved: number | null = null;

  try {
    semestersData = await fetchSemesters();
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

      <DemoBanner />

      <main id="main-content" className="main-content">
        <section className="page-intro">
          <p className="eyebrow">B.Tech CSE · Semesters 1–8</p>
          <h1 className="page-title">Choose a semester to begin</h1>
          <p className="hero-copy">
            Navigate all eight semesters of the synthetic structural B.Tech CSE
            curriculum fixture. Semester 1 holds the polished Binary Search
            demonstration lesson; Semesters 2–8 hold clearly labelled
            placeholder slots awaiting authorized syllabus packs.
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
                  Open full dashboard →
                </Link>
              </p>
            )}
        </section>

        {error && (
          <div className="status-body status-error" role="alert">
            <p className="error-label">
              Unable to load demonstration curriculum
            </p>
            <p className="muted-note">
              {error} — confirm PostgreSQL 18 and FastAPI are running and
              imported.
            </p>
          </div>
        )}

        {semestersData && semestersData.items.length === 0 && !error && (
          <div className="status-body">
            <p className="muted-note">
              No curriculum imported yet. Run{" "}
              <code className="inline-code">
                npm run curriculum:import:demo
              </code>{" "}
              to load the synthetic 8-semester structural fixture.
            </p>
          </div>
        )}

        {semestersData && semestersData.items.length > 0 && (
          <SubjectCatalogFilter
            semesters={semestersData.items}
            subjectsBySemester={subjectsBySemester}
            completedBySubject={completedBySubject}
            showProgress={signedInTotalCompleted !== null}
          />
        )}
      </main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type {
  AssessmentSessionSummary,
  AssessmentSummary,
} from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { fetchAssessments, fetchMyAssessmentSessions } from "@/lib/cycle2-api";
import styles from "./assessments.module.css";

const KIND_LABELS: Record<AssessmentSummary["assessment_kind"], string> = {
  topic_quiz: "Topic Quiz",
  unit_test: "Unit Test",
  mock_exam: "Mock Exam",
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatKind(kind: AssessmentSummary["assessment_kind"]): string {
  return KIND_LABELS[kind] ?? kind;
}

export function AssessmentsHub() {
  const { user, isLoading: authLoading } = useAuth();

  const [catalog, setCatalog] = useState<AssessmentSummary[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRetry, setCatalogRetry] = useState(0);

  const [sessions, setSessions] = useState<AssessmentSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsRetry, setSessionsRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchAssessments(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setCatalog(res.items);
        setCatalogError(null);
        setCatalogLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCatalogError(
          err instanceof Error
            ? err.message
            : "Unable to load published assessments.",
        );
        setCatalogLoading(false);
      });
    return () => controller.abort();
  }, [catalogRetry]);

  const handleRetryCatalog = useCallback(() => {
    setCatalogLoading(true);
    setCatalogError(null);
    setCatalogRetry((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;

    const controller = new AbortController();

    fetchMyAssessmentSessions(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setSessions(res.items);
        setSessionsError(null);
        setSessionsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          setSessions([]);
          setSessionsError(
            "Your session expired. Sign in again to view attempt history.",
          );
        } else {
          setSessionsError(
            err instanceof Error
              ? err.message
              : "Unable to load your assessment history.",
          );
        }
        setSessionsLoading(false);
      });

    return () => controller.abort();
  }, [authLoading, user, sessionsRetry]);

  const handleRetrySessions = useCallback(() => {
    setSessionsLoading(true);
    setSessionsError(null);
    setSessionsRetry((n) => n + 1);
  }, []);

  const visibleSessions = user ? sessions : [];
  const gradedSessions = visibleSessions.filter(
    (s) => s.status !== "in_progress",
  );
  const passedCount = gradedSessions.filter((s) => s.passed).length;
  const inProgressCount = visibleSessions.filter(
    (s) => s.status === "in_progress",
  ).length;
  const demoCount = catalog.filter((item) => item.is_demo).length;

  return (
    <div className={styles.container}>
      <section className="page-intro">
        <p className="eyebrow">Assessments · Server-Graded</p>
        <h1 className="page-title">Timed Assessments</h1>
        <p className="hero-copy">
          Test comprehension under real server-enforced deadlines. Answer keys
          and explanations stay hidden until a session is submitted or expires.
        </p>
      </section>

      {demoCount > 0 && (
        <div className={styles.noticeBanner} role="note">
          <div>
            <p className={styles.noticeTitle}>Synthetic demo items labeled</p>
            <p className={styles.noticeCopy}>
              Assessments tagged <span className="mono">Demo</span> contain
              synthetic sample questions for platform verification rather than
              official university exam papers.
            </p>
          </div>
        </div>
      )}

      <section className="stats-strip" aria-label="Assessment overview">
        <div className="stat-item">
          <span className="viz-metric-label">Published</span>
          <span className="stat-value mono">
            {catalogLoading ? "—" : catalog.length}
          </span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Your Attempts</span>
          <span className="stat-value mono">
            {authLoading || !user || sessionsLoading
              ? "—"
              : visibleSessions.length}
          </span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Passed</span>
          <span className="stat-value mono">
            {authLoading || !user || sessionsLoading ? "—" : passedCount}
          </span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Active Sessions</span>
          <span className="stat-value mono">
            {authLoading || !user || sessionsLoading ? "—" : inProgressCount}
          </span>
        </div>
      </section>

      <section
        className={styles.sectionBlock}
        aria-labelledby="catalog-heading"
      >
        <div className="section-heading-row">
          <h2 id="catalog-heading" className="section-title">
            Available Assessments
          </h2>
          <span className="muted-note">
            Public catalog · Answer keys withheld
          </span>
        </div>

        {catalogLoading ? (
          <div className={styles.catalogList} aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className={styles.skeletonCard}>
                <div className={styles.skeletonBar} style={{ width: "38%" }} />
                <div className={styles.skeletonTitle} />
                <div className={styles.skeletonBar} style={{ width: "92%" }} />
                <div className={styles.skeletonBar} style={{ width: "65%" }} />
              </div>
            ))}
          </div>
        ) : catalogError ? (
          <div className="viz-error" role="alert">
            <span>{catalogError}</span>
            <button
              type="button"
              className="action-button"
              onClick={handleRetryCatalog}
            >
              Retry
            </button>
          </div>
        ) : catalog.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              No assessments are currently published. Check back once your
              course publishes a topic quiz, unit test, or mock exam.
            </p>
          </div>
        ) : (
          <ul className={styles.catalogList}>
            {catalog.map((assessment) => (
              <li key={assessment.id} className={styles.catalogCard}>
                <div className={styles.cardBadges}>
                  <span className={styles.kindTag}>
                    {formatKind(assessment.assessment_kind)}
                  </span>
                  {assessment.is_demo && (
                    <span className={styles.demoTag}>Demo</span>
                  )}
                </div>

                <h3 className={styles.cardTitle}>
                  <Link
                    href={`/assessments/${encodeURIComponent(assessment.slug)}`}
                    className="topic-link"
                  >
                    {assessment.title}
                  </Link>
                </h3>

                {assessment.description && (
                  <p className={styles.cardDesc}>{assessment.description}</p>
                )}

                <dl className={styles.metaGrid}>
                  <div className={styles.metaCell}>
                    <dt className={styles.metaLabel}>Questions</dt>
                    <dd className={styles.metaValue} style={{ margin: 0 }}>
                      {assessment.question_count}
                    </dd>
                  </div>
                  <div className={styles.metaCell}>
                    <dt className={styles.metaLabel}>Total Points</dt>
                    <dd className={styles.metaValue} style={{ margin: 0 }}>
                      {assessment.total_points} pts
                    </dd>
                  </div>
                  <div className={styles.metaCell}>
                    <dt className={styles.metaLabel}>Time Limit</dt>
                    <dd className={styles.metaValue} style={{ margin: 0 }}>
                      {assessment.time_limit_minutes} min
                    </dd>
                  </div>
                  <div className={styles.metaCell}>
                    <dt className={styles.metaLabel}>Passing Score</dt>
                    <dd className={styles.metaValue} style={{ margin: 0 }}>
                      {assessment.passing_score_pct}%
                    </dd>
                  </div>
                </dl>

                <div className={styles.cardFooter}>
                  <Link
                    href={`/assessments/${encodeURIComponent(assessment.slug)}`}
                    className="action-button action-primary"
                  >
                    View details →
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className={styles.sectionBlock}
        aria-labelledby="history-heading"
      >
        <div className="section-heading-row">
          <h2 id="history-heading" className="section-title">
            Your Attempt History
          </h2>
          {user && !sessionsLoading && (
            <button
              type="button"
              className="action-button"
              onClick={handleRetrySessions}
            >
              Refresh history
            </button>
          )}
        </div>

        {authLoading ? (
          <div className={styles.skeletonCard} aria-busy="true">
            <div className={styles.skeletonBar} style={{ width: "45%" }} />
            <div className={styles.skeletonBar} style={{ width: "80%" }} />
          </div>
        ) : !user ? (
          <div className="empty-state">
            <p className="muted-note">
              Sign in to start timed assessment sessions and track your graded
              attempt history.
            </p>
            <div className={styles.inlineActions} style={{ marginTop: "1rem" }}>
              <Link
                href="/login?next=/assessments"
                className="action-button action-primary"
              >
                Sign in to track attempts
              </Link>
              <Link href="/register" className="action-button">
                Create account
              </Link>
            </div>
          </div>
        ) : sessionsLoading ? (
          <div className={styles.skeletonCard} aria-busy="true">
            <div className={styles.skeletonBar} style={{ width: "60%" }} />
            <div className={styles.skeletonBar} style={{ width: "90%" }} />
            <div className={styles.skeletonBar} style={{ width: "75%" }} />
          </div>
        ) : sessionsError ? (
          <div className="viz-error" role="alert">
            <span>{sessionsError}</span>
            <button
              type="button"
              className="action-button"
              onClick={handleRetrySessions}
            >
              Retry
            </button>
          </div>
        ) : visibleSessions.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              You have not started any assessment sessions yet. Open an
              assessment above to begin your first timed attempt.
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.historyTable}>
              <thead>
                <tr>
                  <th scope="col">Assessment</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Status</th>
                  <th scope="col">Score</th>
                  <th scope="col">Result</th>
                  <th scope="col">Started</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleSessions.map((session) => {
                  const isActive = session.status === "in_progress";
                  const sessionHref = `/assessments/sessions/${encodeURIComponent(session.session_id)}`;
                  return (
                    <tr key={session.session_id}>
                      <td>
                        <Link href={sessionHref} className="inline-link">
                          {session.assessment_title}
                        </Link>
                      </td>
                      <td className="mono">
                        {formatKind(session.assessment_kind)}
                      </td>
                      <td>
                        <span
                          className={`${styles.statusPill} ${
                            session.status === "in_progress"
                              ? styles.statusInProgress
                              : session.status === "expired"
                                ? styles.statusExpired
                                : ""
                          }`}
                        >
                          {session.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="mono">
                        {isActive
                          ? "—"
                          : `${session.earned_points} / ${session.total_points} (${session.score_pct}%)`}
                      </td>
                      <td>
                        {isActive ? (
                          <span className="muted-note">Pending</span>
                        ) : (
                          <span
                            className={`${styles.statusPill} ${
                              session.passed
                                ? styles.statusPassed
                                : styles.statusFailed
                            }`}
                          >
                            {session.passed ? "Passed" : "Not passed"}
                          </span>
                        )}
                      </td>
                      <td className="mono">
                        {formatDateTime(session.started_at)}
                      </td>
                      <td>
                        <Link href={sessionHref} className="inline-link">
                          {isActive ? "Resume →" : "Review →"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

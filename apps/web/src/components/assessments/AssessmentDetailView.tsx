"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { AssessmentDetailResponse } from "@kikiza/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import {
  fetchAssessmentDetail,
  startAssessmentSession,
} from "@/lib/cycle2-api";
import styles from "./assessments.module.css";

const KIND_LABELS: Record<AssessmentDetailResponse["assessment_kind"], string> =
  {
    topic_quiz: "Topic Quiz",
    unit_test: "Unit Test",
    mock_exam: "Mock Exam",
  };

export function AssessmentDetailView({ slug }: { slug: string }) {
  const router = useRouter();
  const { user, csrfToken, isLoading: authLoading } = useAuth();

  const [assessment, setAssessment] = useState<AssessmentDetailResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetchAssessmentDetail(slug, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setAssessment(res);
        setNotFound(false);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
          setError(null);
        } else {
          setNotFound(false);
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load assessment details.",
          );
        }
        setLoading(false);
      });

    return () => controller.abort();
  }, [slug, retryTick]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setNotFound(false);
    setError(null);
    setRetryTick((n) => n + 1);
  }, []);

  const handleStartSession = useCallback(async () => {
    if (!csrfToken) {
      setNeedsSignIn(true);
      setStartError(
        "Your session could not be verified. Please sign in again.",
      );
      return;
    }

    setStarting(true);
    setStartError(null);
    setNeedsSignIn(false);

    try {
      const res = await startAssessmentSession(slug, csrfToken);
      router.push(
        `/assessments/sessions/${encodeURIComponent(res.session_id)}`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setNeedsSignIn(true);
        setStartError("Please sign in to start a timed assessment session.");
      } else if (err instanceof ApiError && err.status === 404) {
        setStartError("This assessment is no longer available.");
      } else {
        setStartError(
          err instanceof Error
            ? err.message
            : "Could not start the timed session. Please try again.",
        );
      }
      setStarting(false);
    }
  }, [csrfToken, router, slug]);

  const loginHref = `/login?next=${encodeURIComponent(`/assessments/${slug}`)}`;

  if (loading) {
    return (
      <div className={styles.container} aria-busy="true">
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: "28%" }} />
          <div className={styles.skeletonTitle} />
          <div className={styles.skeletonBar} style={{ width: "86%" }} />
          <div className={styles.skeletonBar} style={{ width: "54%" }} />
        </div>
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: "40%" }} />
          <div className={styles.skeletonBar} style={{ width: "92%" }} />
          <div className={styles.skeletonBar} style={{ width: "78%" }} />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={styles.container}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/assessments">Assessments</Link>
          <span aria-hidden="true">/</span>
          <span>Not found</span>
        </nav>
        <div className={styles.centeredPanel} role="alert">
          <p className="eyebrow">HTTP 404</p>
          <h1 className={styles.centeredTitle}>Assessment not found</h1>
          <p className={styles.centeredCopy}>
            This assessment does not exist or has not been published.
          </p>
          <div className={styles.inlineActions}>
            <Link href="/assessments" className="action-button action-primary">
              Back to Assessments
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !assessment) {
    return (
      <div className={styles.container}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/assessments">Assessments</Link>
          <span aria-hidden="true">/</span>
          <span>Error</span>
        </nav>
        <div className="viz-error" role="alert">
          <span>{error ?? "Unable to load assessment details."}</span>
          <div className={styles.inlineActions}>
            <button
              type="button"
              className="action-button"
              onClick={handleRetry}
            >
              Retry
            </button>
            <Link href="/assessments" className="action-button">
              Back to Assessments
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const orderedQuestions = [...assessment.questions].sort(
    (a, b) => a.sequence_order - b.sequence_order,
  );

  return (
    <div className={styles.container}>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/assessments">Assessments</Link>
        <span aria-hidden="true">/</span>
        <span>{assessment.title}</span>
      </nav>

      <section className={styles.detailHeader}>
        <div className={styles.cardBadges}>
          <span className={styles.kindTag}>
            {KIND_LABELS[assessment.assessment_kind] ??
              assessment.assessment_kind}
          </span>
          {assessment.is_demo && (
            <span className={styles.demoTag}>Demo Assessment</span>
          )}
        </div>
        <h1 className="page-title">{assessment.title}</h1>
        {assessment.description && (
          <p className="hero-copy">{assessment.description}</p>
        )}

        <div className={styles.detailActions}>
          {authLoading ? (
            <button
              type="button"
              className="action-button action-primary"
              disabled
            >
              Checking session…
            </button>
          ) : user ? (
            <button
              type="button"
              className="action-button action-primary"
              onClick={handleStartSession}
              disabled={starting || orderedQuestions.length === 0}
            >
              {starting ? "Starting timed session…" : "Start Timed Session"}
            </button>
          ) : (
            <Link href={loginHref} className="action-button action-primary">
              Sign in to Start Timed Session
            </Link>
          )}
          <Link href="/assessments" className="action-button">
            Back to catalog
          </Link>
        </div>

        {startError && (
          <div className="viz-error" role="alert">
            <span>{startError}</span>
            {needsSignIn && (
              <Link href={loginHref} className="action-button">
                Sign in
              </Link>
            )}
          </div>
        )}
      </section>

      <section className="stats-strip" aria-label="Assessment specifications">
        <div className="stat-item">
          <span className="viz-metric-label">Questions</span>
          <span className="stat-value mono">{orderedQuestions.length}</span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Total Points</span>
          <span className="stat-value mono">{assessment.total_points}</span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Time Limit</span>
          <span className="stat-value mono">
            {assessment.time_limit_minutes} min
          </span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Passing Score</span>
          <span className="stat-value mono">
            {assessment.passing_score_pct}%
          </span>
        </div>
      </section>

      <section
        className={styles.confidentialityBox}
        aria-label="Instructions and confidentiality"
      >
        <p className={styles.noticeTitle}>Instructions & grading policy</p>
        <p className={styles.noticeCopy}>
          Explanations and scores are revealed only after submission or
          expiration. Your countdown starts on the server the moment you launch
          the session and continues even if you close this tab. Draft selections
          are stored temporarily in this browser tab until you submit.
        </p>
      </section>

      <section
        className={styles.sectionBlock}
        aria-labelledby="preview-heading"
      >
        <div className="section-heading-row">
          <h2 id="preview-heading" className="section-title">
            Question Preview
          </h2>
          <span className="muted-note">
            Prompts and point weights only · Answer choices appear inside the
            timed session
          </span>
        </div>

        {orderedQuestions.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              This assessment currently has no published questions.
            </p>
          </div>
        ) : (
          <ol className={styles.previewList}>
            {orderedQuestions.map((question, idx) => (
              <li key={question.question_id} className={styles.previewItem}>
                <span className={styles.previewIndex}>
                  Q{String(idx + 1).padStart(2, "0")}
                </span>
                <div>
                  <p className={styles.previewPrompt}>{question.prompt}</p>
                  <div className={styles.previewMeta}>
                    <span className="meta-pill meta-pill-subtle">
                      {question.difficulty}
                    </span>
                    <span className="meta-pill meta-pill-subtle">
                      {question.question_type.replace(/_/g, " ")}
                    </span>
                  </div>
                </div>
                <span className={styles.previewPoints}>
                  {question.points} {question.points === 1 ? "pt" : "pts"}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

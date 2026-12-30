"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AssessmentAnswerSubmission,
  AssessmentQuestionPublic,
  AssessmentQuestionResult,
  AssessmentSessionDetailResponse,
} from "@kikiza/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import {
  fetchAssessmentSessionDetail,
  submitAssessmentSession,
} from "@/lib/cycle2-api";
import styles from "./assessments.module.css";

const DRAFT_PREFIX = "kikiza-assessment-draft:";

function getDraftKey(sessionId: string): string {
  return `${DRAFT_PREFIX}${sessionId}`;
}

function readDraftAnswers(
  sessionId: string,
  questions: AssessmentQuestionPublic[],
): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(getDraftKey(sessionId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }
    const maxOptionByQuestion = new Map<string, number>();
    for (const q of questions) {
      maxOptionByQuestion.set(q.question_id, q.options.length);
    }
    const clean: Record<string, number> = {};
    for (const [qid, value] of Object.entries(parsed)) {
      const optionCount = maxOptionByQuestion.get(qid);
      if (
        optionCount !== undefined &&
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 0 &&
        value < optionCount
      ) {
        clean[qid] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeDraftAnswers(
  sessionId: string,
  answers: Record<string, number>,
): void {
  if (typeof window === "undefined") return;
  try {
    // Store only { question_id: selected_option_index } — never tokens or PII.
    window.sessionStorage.setItem(
      getDraftKey(sessionId),
      JSON.stringify(answers),
    );
  } catch {
    // Ignore storage quota or restricted browsing context errors.
  }
}

function clearDraftAnswers(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(getDraftKey(sessionId));
  } catch {
    // Ignore storage errors.
  }
}

function formatOptionLabel(index: number): string {
  if (index >= 0 && index < 26) {
    return String.fromCharCode(65 + index);
  }
  return `#${index + 1}`;
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function buildAnswerPayload(
  draft: Record<string, number>,
): AssessmentAnswerSubmission[] {
  return Object.entries(draft).map(([question_id, selected_option_index]) => ({
    question_id,
    selected_option_index,
  }));
}

export function AssessmentSessionView({ sessionId }: { sessionId: string }) {
  const { user, csrfToken, isLoading: authLoading } = useAuth();

  const [session, setSession] =
    useState<AssessmentSessionDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // Keeps option text strictly in memory if the student submitted during this view.
  const [optionTextMap, setOptionTextMap] = useState<Map<string, string[]>>(
    () => new Map(),
  );

  const [draftAnswers, setDraftAnswers] = useState<Record<string, number>>({});
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [timerAnnouncement, setTimerAnnouncement] = useState<string>("");
  const announcedRef = useRef<{
    fiveMin: boolean;
    oneMin: boolean;
    zero: boolean;
  }>({
    fiveMin: false,
    oneMin: false,
    zero: false,
  });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const autoSubmittedRef = useRef(false);
  const draftAnswersRef = useRef<Record<string, number>>({});
  const confirmCancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    draftAnswersRef.current = draftAnswers;
  }, [draftAnswers]);

  const loadSession = useCallback(
    (signal?: AbortSignal) => {
      fetchAssessmentSessionDetail(sessionId, signal)
        .then((res) => {
          if (signal?.aborted) return;
          setSession(res);
          setNotFound(false);
          setUnauthenticated(false);
          setLoadError(null);

          if (res.status === "in_progress") {
            const ordered = [...(res.questions ?? [])].sort(
              (a, b) => a.sequence_order - b.sequence_order,
            );
            const map = new Map<string, string[]>();
            for (const q of ordered) {
              map.set(q.question_id, q.options);
            }
            setOptionTextMap(map);

            const restored = readDraftAnswers(sessionId, ordered);
            draftAnswersRef.current = restored;
            setDraftAnswers(restored);
            setDraftHydrated(true);

            const expiresAtMs = Date.parse(res.expires_at);
            if (!Number.isNaN(expiresAtMs)) {
              setRemainingMs(Math.max(0, expiresAtMs - Date.now()));
            }
          } else {
            // Session already graded or expired — always discard any stale draft.
            clearDraftAnswers(sessionId);
            draftAnswersRef.current = {};
            setDraftAnswers({});
            setDraftHydrated(false);
            setRemainingMs(null);
          }
          setLoading(false);
        })
        .catch((err) => {
          if (signal?.aborted) return;
          if (err instanceof ApiError && err.status === 404) {
            setNotFound(true);
            setUnauthenticated(false);
            setLoadError(null);
          } else if (err instanceof ApiError && err.status === 401) {
            setUnauthenticated(true);
            setNotFound(false);
            setLoadError(null);
          } else {
            setNotFound(false);
            setUnauthenticated(false);
            setLoadError(
              err instanceof Error
                ? err.message
                : "Unable to load this assessment session.",
            );
          }
          setLoading(false);
        });
    },
    [sessionId],
  );

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    loadSession(controller.signal);
    return () => controller.abort();
  }, [authLoading, user, retryTick, loadSession]);

  // Persist draft answers in sessionStorage whenever student modifies selections.
  useEffect(() => {
    if (!draftHydrated || !session || session.status !== "in_progress") return;
    writeDraftAnswers(sessionId, draftAnswers);
  }, [draftAnswers, draftHydrated, session, sessionId]);

  const orderedQuestions = useMemo(() => {
    if (!session || session.status !== "in_progress" || !session.questions) {
      return [];
    }
    return [...session.questions].sort(
      (a, b) => a.sequence_order - b.sequence_order,
    );
  }, [session]);

  const executeSubmit = useCallback(
    async (mode: "manual" | "auto") => {
      if (!csrfToken) {
        setSubmitError(
          "Your session could not be verified (missing CSRF token). Please reload or sign in again.",
        );
        return;
      }

      setSubmitting(true);
      setSubmitError(null);
      setConfirmOpen(false);
      if (mode === "auto") {
        setInfoNotice(
          "Time expired. Submitting your saved answers for grading…",
        );
      }

      const payload = buildAnswerPayload(draftAnswersRef.current);

      try {
        const res = await submitAssessmentSession(
          sessionId,
          payload,
          csrfToken,
        );
        clearDraftAnswers(sessionId);
        draftAnswersRef.current = {};
        setDraftAnswers({});
        setDraftHydrated(false);
        setRemainingMs(null);
        setInfoNotice(
          res.status === "expired"
            ? "Time limit elapsed. Your session has been finalized and graded by the server."
            : "Assessment submitted and graded by the server.",
        );
        setSession((prev) =>
          prev
            ? {
                ...prev,
                status: res.status,
                submitted_at: res.submitted_at,
                earned_points: res.earned_points,
                total_points: res.total_points,
                score_pct: res.score_pct,
                passing_score_pct: res.passing_score_pct,
                passed: res.passed,
                questions: null,
                results: res.results,
              }
            : prev,
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          // Double submit or already finalized elsewhere — re-fetch authoritative state.
          clearDraftAnswers(sessionId);
          draftAnswersRef.current = {};
          setDraftAnswers({});
          setDraftHydrated(false);
          setInfoNotice(
            "This session was already submitted. Loaded the authoritative server-graded results.",
          );
          try {
            const fresh = await fetchAssessmentSessionDetail(sessionId);
            setSession(fresh);
            setRemainingMs(null);
          } catch {
            setSubmitError(
              "Session was already submitted, but refreshed results could not be loaded.",
            );
          }
        } else if (err instanceof ApiError && err.status === 401) {
          setUnauthenticated(true);
        } else {
          setSubmitError(
            err instanceof Error
              ? err.message
              : "Submission failed. Your draft answers are still saved in this tab.",
          );
        }
      } finally {
        setSubmitting(false);
      }
    },
    [csrfToken, sessionId],
  );

  // Authoritative server-deadline countdown ticker.
  useEffect(() => {
    if (!session || session.status !== "in_progress") return;
    const expiresAtMs = Date.parse(session.expires_at);
    if (Number.isNaN(expiresAtMs)) return;

    const tick = () => {
      const next = Math.max(0, expiresAtMs - Date.now());
      setRemainingMs(next);

      if (
        next <= 5 * 60 * 1000 &&
        next > 60 * 1000 &&
        !announcedRef.current.fiveMin
      ) {
        announcedRef.current.fiveMin = true;
        setTimerAnnouncement("Five minutes remaining.");
      }
      if (next <= 60 * 1000 && next > 0 && !announcedRef.current.oneMin) {
        announcedRef.current.oneMin = true;
        setTimerAnnouncement("One minute remaining.");
      }
      if (next === 0 && !announcedRef.current.zero) {
        announcedRef.current.zero = true;
        setTimerAnnouncement("Time has expired. Finalizing session.");
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [session]);

  // Auto-submit once when server deadline elapses.
  useEffect(() => {
    if (
      !session ||
      session.status !== "in_progress" ||
      remainingMs === null ||
      remainingMs > 0 ||
      autoSubmittedRef.current ||
      !csrfToken
    ) {
      return;
    }
    autoSubmittedRef.current = true;
    void executeSubmit("auto");
  }, [session, remainingMs, csrfToken, executeSubmit]);

  // Dialog keyboard Escape and initial focus.
  useEffect(() => {
    if (!confirmOpen) return;
    confirmCancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen]);

  const isExpiredLock =
    session?.status === "in_progress" &&
    remainingMs !== null &&
    remainingMs <= 0;
  const editingDisabled = submitting || isExpiredLock;

  const handleSelectOption = useCallback(
    (questionId: string, optionIndex: number) => {
      if (editingDisabled) return;
      setDraftAnswers((prev) => {
        const next = { ...prev, [questionId]: optionIndex };
        draftAnswersRef.current = next;
        return next;
      });
    },
    [editingDisabled],
  );

  const handleClearOption = useCallback(
    (questionId: string) => {
      if (editingDisabled) return;
      setDraftAnswers((prev) => {
        const next = { ...prev };
        delete next[questionId];
        draftAnswersRef.current = next;
        return next;
      });
    },
    [editingDisabled],
  );

  const handleRadioKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLButtonElement>,
      questionId: string,
      optionIndex: number,
      totalOptions: number,
    ) => {
      if (editingDisabled || totalOptions <= 0) return;
      let targetIndex: number | null = null;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        targetIndex = (optionIndex + 1) % totalOptions;
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        targetIndex = (optionIndex - 1 + totalOptions) % totalOptions;
      }
      if (targetIndex === null) return;
      e.preventDefault();
      handleSelectOption(questionId, targetIndex);
      const group = e.currentTarget.closest('[role="radiogroup"]');
      const radios =
        group?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      radios?.[targetIndex]?.focus();
    },
    [editingDisabled, handleSelectOption],
  );

  const loginHref = `/login?next=${encodeURIComponent(`/assessments/sessions/${sessionId}`)}`;

  if (authLoading || (user && loading)) {
    return (
      <div className={styles.container} aria-busy="true">
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: "32%" }} />
          <div className={styles.skeletonTitle} />
          <div className={styles.skeletonBar} style={{ width: "78%" }} />
        </div>
        <div className={styles.skeletonCard}>
          <div className={styles.skeletonBar} style={{ width: "90%" }} />
          <div className={styles.skeletonBar} style={{ width: "72%" }} />
          <div className={styles.skeletonBar} style={{ width: "64%" }} />
        </div>
      </div>
    );
  }

  if (!user || unauthenticated) {
    return (
      <div className={styles.container}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/assessments">Assessments</Link>
          <span aria-hidden="true">/</span>
          <span>Session</span>
        </nav>
        <div className={styles.centeredPanel}>
          <p className="eyebrow">Authentication required</p>
          <h1 className={styles.centeredTitle}>
            Sign in to access your session
          </h1>
          <p className={styles.centeredCopy}>
            Assessment sessions are private to your account. Sign in to resume
            an active attempt or review your graded results.
          </p>
          <div className={styles.inlineActions}>
            <Link href={loginHref} className="action-button action-primary">
              Sign in
            </Link>
            <Link href="/assessments" className="action-button">
              Back to Assessments
            </Link>
          </div>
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
          <span>Session not found</span>
        </nav>
        <div className={styles.centeredPanel} role="alert">
          <p className="eyebrow">HTTP 404</p>
          <h1 className={styles.centeredTitle}>Assessment session not found</h1>
          <p className={styles.centeredCopy}>
            This session does not exist or belongs to another account.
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

  if (loadError || !session) {
    return (
      <div className={styles.container}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/assessments">Assessments</Link>
          <span aria-hidden="true">/</span>
          <span>Session error</span>
        </nav>
        <div className="viz-error" role="alert">
          <span>{loadError ?? "Unable to load this assessment session."}</span>
          <div className={styles.inlineActions}>
            <button
              type="button"
              className="action-button"
              onClick={() => {
                setLoading(true);
                setNotFound(false);
                setUnauthenticated(false);
                setLoadError(null);
                setRetryTick((n) => n + 1);
              }}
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

  // --- GRADED / EXPIRED VIEW ---
  if (session.status === "submitted" || session.status === "expired") {
    const results: AssessmentQuestionResult[] = session.results ?? [];
    const correctCount = results.filter((r) => r.is_correct).length;
    const scorePct = Math.min(100, Math.max(0, session.score_pct));
    const passingPct = Math.min(100, Math.max(0, session.passing_score_pct));

    return (
      <div className={styles.container}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/assessments">Assessments</Link>
          <span aria-hidden="true">/</span>
          <Link
            href={`/assessments/${encodeURIComponent(session.assessment_slug)}`}
          >
            {session.assessment_title}
          </Link>
          <span aria-hidden="true">/</span>
          <span>Results</span>
        </nav>

        <section className="page-intro">
          <div
            className={styles.cardBadges}
            style={{ marginBottom: "0.75rem" }}
          >
            <span
              className={`${styles.statusPill} ${
                session.status === "expired" ? styles.statusExpired : ""
              }`}
            >
              {session.status}
            </span>
            <span
              className={`${styles.statusPill} ${
                session.passed ? styles.statusPassed : styles.statusFailed
              }`}
            >
              {session.passed ? "Passed" : "Not passed"}
            </span>
          </div>
          <h1 className="page-title">{session.assessment_title}</h1>
          <p className="hero-copy">
            Authoritative server-graded results submitted{" "}
            <span className="mono">
              {formatTimestamp(session.submitted_at)}
            </span>
            .
          </p>
        </section>

        {infoNotice && (
          <div
            className={`${styles.noticeBanner} ${
              session.passed ? styles.noticeBannerOk : ""
            }`}
            role="status"
          >
            <p className={styles.noticeCopy} style={{ color: "inherit" }}>
              {infoNotice}
            </p>
          </div>
        )}

        <section className="stats-strip" aria-label="Score summary">
          <div className="stat-item">
            <span className="viz-metric-label">Score</span>
            <span className="stat-value mono">
              {session.earned_points} / {session.total_points}
            </span>
          </div>
          <div className="stat-item">
            <span className="viz-metric-label">Percentage</span>
            <span className="stat-value mono">{scorePct}%</span>
          </div>
          <div className="stat-item">
            <span className="viz-metric-label">Passing Threshold</span>
            <span className="stat-value mono">{passingPct}%</span>
          </div>
          <div className="stat-item">
            <span className="viz-metric-label">Correct Answers</span>
            <span className="stat-value mono">
              {correctCount} / {results.length}
            </span>
          </div>
        </section>

        <section
          className={styles.scoreBarWrap}
          aria-label={`Score ${scorePct}% compared to ${passingPct}% passing threshold`}
        >
          <div className={styles.scoreBarTrack}>
            <div
              className={
                session.passed
                  ? styles.scoreBarFillPassed
                  : styles.scoreBarFillFailed
              }
              style={{ width: `${scorePct}%` }}
            />
            <div
              className={styles.thresholdMarker}
              style={{ left: `${passingPct}%` }}
              title={`Passing threshold: ${passingPct}%`}
            />
          </div>
          <div className={styles.scoreBarLabels}>
            <span>0%</span>
            <span>Pass mark: {passingPct}%</span>
            <span>100%</span>
          </div>
        </section>

        <section
          className={styles.sectionBlock}
          aria-labelledby="results-heading"
        >
          <div className="section-heading-row">
            <h2 id="results-heading" className="section-title">
              Question-by-Question Review
            </h2>
            <div className={styles.inlineActions}>
              <Link
                href={`/assessments/${encodeURIComponent(session.assessment_slug)}`}
                className="action-button"
              >
                View assessment
              </Link>
              <Link
                href="/assessments"
                className="action-button action-primary"
              >
                Back to catalog
              </Link>
            </div>
          </div>

          {results.length === 0 ? (
            <div className="empty-state">
              <p className="muted-note">
                No question results were recorded for this session.
              </p>
            </div>
          ) : (
            <ol className={styles.resultsList}>
              {results.map((item, idx) => {
                const selIdx = item.selected_option_index ?? null;
                const unanswered = selIdx === null;
                const optionsForQ = optionTextMap.get(item.question_id);
                const selectedText =
                  selIdx !== null && optionsForQ
                    ? optionsForQ[selIdx]
                    : undefined;

                return (
                  <li
                    key={item.question_id}
                    className={`${styles.resultCard} ${
                      item.is_correct
                        ? styles.resultCardCorrect
                        : styles.resultCardIncorrect
                    }`}
                  >
                    <div className={styles.resultHeader}>
                      <span className="mono muted-inline">
                        Question {idx + 1}
                      </span>
                      <div className={styles.cardBadges}>
                        <span
                          className={`${styles.statusPill} ${
                            item.is_correct
                              ? styles.statusPassed
                              : styles.statusFailed
                          }`}
                        >
                          {unanswered
                            ? "Unanswered"
                            : item.is_correct
                              ? "Correct"
                              : "Incorrect"}
                        </span>
                        <span className={styles.previewPoints}>
                          {item.points_earned} / {item.points_possible} pts
                        </span>
                      </div>
                    </div>

                    <p className={styles.resultPrompt}>{item.prompt}</p>

                    <div className={styles.resultMetaRow}>
                      <span>
                        Your selection:{" "}
                        <strong className="mono">
                          {selIdx === null
                            ? "None"
                            : `Option ${formatOptionLabel(selIdx)}`}
                        </strong>
                        {selectedText ? ` — ${selectedText}` : ""}
                      </span>
                    </div>

                    <div className={styles.explanationBox}>
                      <span className={styles.explanationLabel}>
                        Explanation
                      </span>
                      <p className={styles.explanationText}>
                        {item.explanation}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    );
  }

  // --- IN PROGRESS VIEW ---
  const totalQuestions = orderedQuestions.length;
  const safeIndex =
    totalQuestions > 0 ? Math.min(currentIndex, totalQuestions - 1) : 0;
  const activeQuestion = orderedQuestions[safeIndex];
  const answeredCount = orderedQuestions.filter(
    (q) => draftAnswers[q.question_id] !== undefined,
  ).length;
  const unansweredCount = totalQuestions - answeredCount;
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const isWarnTime =
    remainingMs !== null &&
    remainingMs <= 5 * 60 * 1000 &&
    remainingMs > 60 * 1000;
  const isErrTime = remainingMs !== null && remainingMs <= 60 * 1000;

  return (
    <div className={styles.container}>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/assessments">Assessments</Link>
        <span aria-hidden="true">/</span>
        <Link
          href={`/assessments/${encodeURIComponent(session.assessment_slug)}`}
        >
          {session.assessment_title}
        </Link>
        <span aria-hidden="true">/</span>
        <span>Active Session</span>
      </nav>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {timerAnnouncement}
      </div>

      <section className={styles.sessionTopBar} aria-label="Session status">
        <div className={styles.sessionTitleBlock}>
          <span className="eyebrow" style={{ marginBottom: 0 }}>
            In Progress · Server Deadline
          </span>
          <h1 className={styles.sessionTitle}>{session.assessment_title}</h1>
        </div>

        <div className={styles.timerBlock}>
          <div
            className={`${styles.timerBox} ${
              isErrTime ? styles.timerErr : isWarnTime ? styles.timerWarn : ""
            }`}
          >
            <span className={styles.timerLabel}>Time Remaining</span>
            <span className={styles.timerValue}>
              {remainingMs === null ? "—" : formatRemaining(remainingMs)}
            </span>
          </div>
          <button
            type="button"
            className="action-button action-primary"
            onClick={() => setConfirmOpen(true)}
            disabled={editingDisabled}
          >
            {submitting ? "Submitting…" : "Submit Assessment"}
          </button>
        </div>
      </section>

      {isExpiredLock && (
        <div
          className={`${styles.noticeBanner} ${styles.noticeBannerErr}`}
          role="alert"
        >
          <div>
            <p className={styles.noticeTitle}>Time expired</p>
            <p className={styles.noticeCopy} style={{ color: "inherit" }}>
              Editing is locked because the server deadline has passed.{" "}
              {submitting
                ? "Finalizing your session now…"
                : "If automatic submission did not complete, finalize manually."}
            </p>
          </div>
          {!submitting && (
            <button
              type="button"
              className="action-button action-primary"
              onClick={() => void executeSubmit("manual")}
            >
              Finalize & View Results
            </button>
          )}
        </div>
      )}

      {infoNotice && !isExpiredLock && (
        <div className={styles.noticeBanner} role="status">
          <p className={styles.noticeCopy} style={{ color: "inherit" }}>
            {infoNotice}
          </p>
        </div>
      )}

      {submitError && (
        <div className="viz-error" role="alert">
          <span>{submitError}</span>
          <button
            type="button"
            className="action-button"
            onClick={() => void executeSubmit("manual")}
            disabled={submitting}
          >
            Retry Submit
          </button>
        </div>
      )}

      {totalQuestions === 0 ? (
        <div className="empty-state">
          <p className="muted-note">
            No questions were found in this assessment session.
          </p>
        </div>
      ) : (
        <div className={styles.workspaceGrid}>
          {activeQuestion && (
            <article
              className={styles.questionCard}
              aria-labelledby={`question-heading-${activeQuestion.question_id}`}
            >
              <div className={styles.questionHeader}>
                <div className={styles.cardBadges}>
                  <span className={styles.kindTag}>
                    Question {safeIndex + 1} of {totalQuestions}
                  </span>
                  <span className="meta-pill meta-pill-subtle">
                    {activeQuestion.difficulty}
                  </span>
                </div>
                <span className={styles.previewPoints}>
                  {activeQuestion.points}{" "}
                  {activeQuestion.points === 1 ? "pt" : "pts"}
                </span>
              </div>

              <h2
                id={`question-heading-${activeQuestion.question_id}`}
                className={styles.questionPrompt}
              >
                {activeQuestion.prompt}
              </h2>

              <div
                className={styles.optionGroup}
                role="radiogroup"
                aria-labelledby={`question-heading-${activeQuestion.question_id}`}
              >
                {activeQuestion.options.map((optionText, optionIdx) => {
                  const selected =
                    draftAnswers[activeQuestion.question_id] === optionIdx;
                  return (
                    <button
                      key={optionIdx}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={editingDisabled}
                      className={`${styles.optionBtn} ${
                        selected ? styles.optionBtnSelected : ""
                      }`}
                      onClick={() =>
                        handleSelectOption(
                          activeQuestion.question_id,
                          optionIdx,
                        )
                      }
                      onKeyDown={(e) =>
                        handleRadioKeyDown(
                          e,
                          activeQuestion.question_id,
                          optionIdx,
                          activeQuestion.options.length,
                        )
                      }
                    >
                      <span className={styles.optionMarker}>
                        {formatOptionLabel(optionIdx)}
                      </span>
                      <span className={styles.optionText}>{optionText}</span>
                    </button>
                  );
                })}
              </div>

              <div className={styles.questionNavBar}>
                <div className={styles.navGroup}>
                  <button
                    type="button"
                    className="action-button"
                    disabled={safeIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  >
                    ← Previous
                  </button>
                  {draftAnswers[activeQuestion.question_id] !== undefined && (
                    <button
                      type="button"
                      className={styles.clearBtn}
                      disabled={editingDisabled}
                      onClick={() =>
                        handleClearOption(activeQuestion.question_id)
                      }
                    >
                      Clear selection
                    </button>
                  )}
                </div>

                <div className={styles.navGroup}>
                  {safeIndex < totalQuestions - 1 ? (
                    <button
                      type="button"
                      className="action-button action-primary"
                      onClick={() =>
                        setCurrentIndex((i) =>
                          Math.min(totalQuestions - 1, i + 1),
                        )
                      }
                    >
                      Next →
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="action-button action-primary"
                      disabled={editingDisabled}
                      onClick={() => setConfirmOpen(true)}
                    >
                      Review & Submit →
                    </button>
                  )}
                </div>
              </div>
            </article>
          )}

          <aside
            className={styles.navigatorPanel}
            aria-label="Question navigator"
          >
            <div className={styles.navHeader}>
              <h2 className={styles.navTitle}>Questions</h2>
              <span
                className="mono muted-inline"
                style={{ fontSize: "0.78rem" }}
              >
                {answeredCount} / {totalQuestions}
              </span>
            </div>

            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Questions answered"
            >
              <div
                className={styles.progressFill}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className={styles.navGrid}>
              {orderedQuestions.map((q, idx) => {
                const answered = draftAnswers[q.question_id] !== undefined;
                const current = idx === safeIndex;
                return (
                  <button
                    key={q.question_id}
                    type="button"
                    aria-label={`Question ${idx + 1}${answered ? ", answered" : ", unanswered"}`}
                    aria-current={current ? "step" : undefined}
                    className={`${styles.navDot} ${
                      answered ? styles.navDotAnswered : ""
                    } ${current ? styles.navDotCurrent : ""}`}
                    onClick={() => setCurrentIndex(idx)}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className={styles.navLegend}>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatchAnswered} />
                Answered ({answeredCount})
              </span>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatch} />
                Unanswered ({unansweredCount})
              </span>
            </div>

            <p className={styles.draftNote}>
              Draft selections are saved only in this tab until you submit or
              time expires. Final grading runs on the server.
            </p>
          </aside>
        </div>
      )}

      {confirmOpen && (
        <div
          className={styles.dialogBackdrop}
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmOpen(false);
          }}
        >
          <div
            className={styles.dialogCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-dialog-title"
          >
            <h2 id="submit-dialog-title" className={styles.dialogTitle}>
              Submit assessment?
            </h2>
            <p className={styles.dialogBody}>
              Once submitted, your answers are locked and graded by the server.
              Scores and explanations will be revealed immediately.
            </p>

            <div className={styles.dialogStats}>
              <div className={styles.metaCell}>
                <span className={styles.metaLabel}>Answered</span>
                <span className={styles.metaValue}>
                  {answeredCount} / {totalQuestions}
                </span>
              </div>
              <div className={styles.metaCell}>
                <span className={styles.metaLabel}>Time Remaining</span>
                <span className={styles.metaValue}>
                  {remainingMs === null ? "—" : formatRemaining(remainingMs)}
                </span>
              </div>
            </div>

            {unansweredCount > 0 && (
              <p className={styles.dialogWarn} role="alert">
                You have {unansweredCount} unanswered{" "}
                {unansweredCount === 1 ? "question" : "questions"}. Unanswered
                questions receive 0 points.
              </p>
            )}

            <div className={styles.dialogActions}>
              <button
                ref={confirmCancelRef}
                type="button"
                className="action-button"
                onClick={() => setConfirmOpen(false)}
                disabled={submitting}
              >
                Return to Questions
              </button>
              <button
                type="button"
                className="action-button action-primary"
                onClick={() => void executeSubmit("manual")}
                disabled={submitting}
              >
                {submitting ? "Submitting…" : "Confirm & Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

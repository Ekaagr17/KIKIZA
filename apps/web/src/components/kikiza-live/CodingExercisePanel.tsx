"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CodingExerciseDetail,
  CodingExerciseSubmitAccepted,
  CodingExerciseSummary,
  CodingSubmissionResponse,
  CodingTestResultPublic,
  ExecutionStatus,
} from "@kikiza/contracts";
import { useAuth } from "@/components/AuthProvider";
import { CodeEditor } from "@/components/kikiza-live/CodeEditor";
import { ApiError } from "@/lib/api";
import {
  fetchCodingExerciseDetail,
  fetchCodingExercises,
  fetchCodingSubmissions,
  gradeCodingExercise,
  submitCodingExercise,
} from "@/lib/cycle2-api";
import { subscribeExecutionEvents } from "@/lib/execution-api";
import {
  sanitizeInlineLabel,
  sanitizeUntrustedText,
} from "@/lib/sanitize-output";
import styles from "./CodingExercisePanel.module.css";

/**
 * Bounded SSE concurrency so multi-test suites (up to 10 jobs) never exceed
 * the backend's default per-user SSE cap (`kikiza_exec_max_sse_per_user = 4`).
 */
const MAX_CONCURRENT_SSE_STREAMS = 2;

type SubmitPhase = "idle" | "submitting" | "streaming" | "grading";

interface JobProgressItem {
  jobId: string;
  label: string;
  status: ExecutionStatus | "connecting" | "error";
  terminal: boolean;
}

const JOB_STATUS_LABELS: Record<JobProgressItem["status"], string> = {
  connecting: "Connecting",
  queued: "Queued",
  running: "Running",
  succeeded: "Finished",
  failed: "Failed",
  timed_out: "Timed out",
  memory_limit_exceeded: "Memory limit",
  output_truncated: "Output truncated",
  trace_truncated: "Trace truncated",
  tracer_error: "Tracer error",
  sandbox_error: "Sandbox error",
  worker_unavailable: "Worker unavailable",
  cancelled: "Cancelled",
  error: "Stream error",
};

function formatComparisonMode(mode: "exact" | "trimmed_lines"): string {
  return mode === "exact" ? "exact" : "trimmed_lines";
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function describeSubmissionError(err: unknown): {
  message: string;
  authExpired: boolean;
  executionDisabled: boolean;
} {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return {
        message: "Your session expired. Sign in again to submit code.",
        authExpired: true,
        executionDisabled: false,
      };
    }
    if (err.status === 403) {
      return {
        message:
          "Request rejected by security verification (CSRF or permissions). Refresh the page and try again.",
        authExpired: false,
        executionDisabled: false,
      };
    }
    if (err.status === 404) {
      return {
        message: "This coding exercise or execution job could not be found.",
        authExpired: false,
        executionDisabled: false,
      };
    }
    if (err.status === 409) {
      return {
        message:
          "One or more test jobs are still executing. Wait a moment and retry grading.",
        authExpired: false,
        executionDisabled: false,
      };
    }
    if (err.status === 429) {
      return {
        message:
          err.message ||
          "Rate or concurrency limit reached. Wait for active jobs to finish before submitting again.",
        authExpired: false,
        executionDisabled: false,
      };
    }
    if (err.status === 503) {
      return {
        message:
          err.message ||
          "Code execution is disabled pending a hardened production runtime (gVisor / Firecracker / Kata).",
        authExpired: false,
        executionDisabled: true,
      };
    }
    if (err.status === 0) {
      return {
        message:
          "Network error while contacting the execution service. Check your connection and try again.",
        authExpired: false,
        executionDisabled: false,
      };
    }
    return {
      message: err.message,
      authExpired: false,
      executionDisabled: false,
    };
  }
  return {
    message:
      err instanceof Error
        ? err.message
        : "Unexpected error while submitting code.",
    authExpired: false,
    executionDisabled: false,
  };
}

function isExecutionStatus(value: unknown): value is ExecutionStatus {
  return (
    value === "queued" ||
    value === "running" ||
    value === "succeeded" ||
    value === "failed" ||
    value === "timed_out" ||
    value === "memory_limit_exceeded" ||
    value === "output_truncated" ||
    value === "trace_truncated" ||
    value === "tracer_error" ||
    value === "sandbox_error" ||
    value === "worker_unavailable" ||
    value === "cancelled"
  );
}

function jobChipClass(item: JobProgressItem): string {
  if (item.status === "error") return `${styles.jobChip} ${styles.jobChipErr}`;
  if (item.terminal) {
    if (item.status === "succeeded") {
      return `${styles.jobChip} ${styles.jobChipDone}`;
    }
    if (
      item.status === "worker_unavailable" ||
      item.status === "cancelled" ||
      item.status === "timed_out"
    ) {
      return `${styles.jobChip} ${styles.jobChipActive}`;
    }
    return `${styles.jobChip} ${styles.jobChipErr}`;
  }
  if (item.status === "running" || item.status === "connecting") {
    return `${styles.jobChip} ${styles.jobChipActive}`;
  }
  return styles.jobChip ?? "";
}

function TestResultCard({ result }: { result: CodingTestResultPublic }) {
  const safeLabel = sanitizeInlineLabel(result.label, 80);
  const hint = result.hint_on_fail
    ? sanitizeUntrustedText(result.hint_on_fail, {
        preserveNewlines: true,
        maxBytes: 2048,
      })
    : null;

  // Defense-in-depth: never display stdout/expected output for hidden tests.
  const actual = result.is_hidden
    ? null
    : sanitizeUntrustedText(result.actual_stdout ?? "", {
        preserveNewlines: true,
      });
  const expected = result.is_hidden
    ? null
    : sanitizeUntrustedText(result.expected_output ?? "", {
        preserveNewlines: true,
      });

  return (
    <article
      className={`${styles.testCard} ${result.passed ? styles.testCardPass : styles.testCardFail}`}
    >
      <div className={styles.testCardHeader}>
        <span className={styles.testCardTitle}>{safeLabel}</span>
        <span className={result.passed ? styles.badgePass : styles.badgeFail}>
          {result.passed ? "Passed" : "Failed"}
        </span>
      </div>

      {result.is_hidden ? (
        <p className={styles.withheldNote}>Output withheld (hidden test)</p>
      ) : (
        <div className={styles.ioGrid}>
          <div className={styles.ioCol}>
            <span className={styles.ioLabel}>Actual stdout</span>
            {actual && actual.text.length > 0 ? (
              <pre className={styles.ioPre}>{actual.text}</pre>
            ) : (
              <pre className={styles.ioPre}>
                <span className={styles.emptyValue}>(empty)</span>
              </pre>
            )}
            {actual && (actual.strippedControls || actual.truncated) && (
              <p className={styles.sanitizeNote}>
                {[
                  actual.strippedControls
                    ? "Control/ANSI sequences stripped"
                    : null,
                  actual.truncated ? "Display truncated" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          <div className={styles.ioCol}>
            <span className={styles.ioLabel}>Expected output</span>
            {expected && expected.text.length > 0 ? (
              <pre className={styles.ioPre}>{expected.text}</pre>
            ) : (
              <pre className={styles.ioPre}>
                <span className={styles.emptyValue}>(empty)</span>
              </pre>
            )}
          </div>
        </div>
      )}

      {!result.passed && hint && hint.text.length > 0 && (
        <p className={styles.hintNote}>Hint: {hint.text}</p>
      )}
    </article>
  );
}

export function CodingExercisePanel({ topicSlug }: { topicSlug: string }) {
  const { user, csrfToken, isLoading: authLoading, clearSession } = useAuth();

  const [listState, setListState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [listError, setListError] = useState<string | null>(null);
  const [listReloadTick, setListReloadTick] = useState<number>(0);
  const [exercises, setExercises] = useState<CodingExerciseSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [detail, setDetail] = useState<CodingExerciseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [serverReportedDisabled, setServerReportedDisabled] =
    useState<boolean>(false);

  const [code, setCode] = useState<string>("");
  const [breakpoints, setBreakpoints] = useState<Set<number>>(() => new Set());

  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [jobProgress, setJobProgress] = useState<JobProgressItem[]>([]);
  const [pendingGradeJobIds, setPendingGradeJobIds] = useState<string[] | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [activeSubmission, setActiveSubmission] =
    useState<CodingSubmissionResponse | null>(null);
  const [submissions, setSubmissions] = useState<CodingSubmissionResponse[]>(
    [],
  );
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  const abortStreams = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortStreams();
    };
  }, [abortStreams]);

  // 1. Load published coding exercises for this topic.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    abortStreams();

    async function loadList() {
      setListState("loading");
      setListError(null);
      try {
        const res = await fetchCodingExercises(topicSlug, controller.signal);
        if (cancelled) return;
        setExercises(res.items);
        setSelectedId((prev) =>
          prev && res.items.some((item) => item.id === prev)
            ? prev
            : (res.items[0]?.id ?? null),
        );
        setListState("ready");
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setExercises([]);
        setSelectedId(null);
        setListError(
          err instanceof ApiError
            ? err.message
            : "Could not load coding exercises for this topic.",
        );
        setListState("error");
      }
    }

    void loadList();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [topicSlug, listReloadTick, abortStreams]);

  // 2. Load selected exercise detail.
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    let cancelled = false;
    abortStreams();

    async function loadDetail(exerciseId: string) {
      setDetailLoading(true);
      setDetailError(null);
      setSubmitError(null);
      setPhase("idle");
      setJobProgress([]);
      setPendingGradeJobIds(null);
      setActiveSubmission(null);
      setServerReportedDisabled(false);
      setBreakpoints(new Set());

      try {
        const nextDetail = await fetchCodingExerciseDetail(
          exerciseId,
          controller.signal,
        );
        if (cancelled) return;
        setDetail(nextDetail);
        setCode(nextDetail.starter_code);
        setDetailLoading(false);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setDetail(null);
        setDetailError(
          err instanceof ApiError
            ? err.message
            : "Could not load coding exercise details.",
        );
        setDetailLoading(false);
      }
    }

    void loadDetail(selectedId);
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedId, abortStreams]);

  // 3. Load submission history when signed in.
  const refreshSubmissions = useCallback(
    async (exerciseId: string, signal?: AbortSignal) => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const res = await fetchCodingSubmissions(exerciseId, signal);
        if (signal?.aborted) return;
        setSubmissions(res.items);
        setHistoryLoading(false);
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          setSubmissions([]);
          setHistoryLoading(false);
          return;
        }
        setHistoryError(
          err instanceof ApiError
            ? err.message
            : "Could not load submission history.",
        );
        setHistoryLoading(false);
      }
    },
    [clearSession],
  );

  useEffect(() => {
    if (!selectedId || !user) return;
    const controller = new AbortController();
    fetchCodingSubmissions(selectedId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setSubmissions(res.items);
        setHistoryError(null);
        setHistoryLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          setSubmissions([]);
          setHistoryError(null);
          setHistoryLoading(false);
          return;
        }
        setHistoryError(
          err instanceof ApiError
            ? err.message
            : "Could not load submission history.",
        );
        setHistoryLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [selectedId, user, clearSession]);

  const handleToggleBreakpoint = useCallback((line: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  }, []);

  const handleSelectExercise = useCallback(
    (exerciseId: string) => {
      if (exerciseId === selectedId) return;
      abortStreams();
      setSubmissions([]);
      setHistoryError(null);
      setHistoryLoading(Boolean(user));
      setSelectedId(exerciseId);
    },
    [selectedId, abortStreams, user],
  );

  const handleResetStarter = useCallback(() => {
    if (!detail) return;
    setCode(detail.starter_code);
    setSubmitError(null);
  }, [detail]);

  const handleCancelWait = useCallback(() => {
    abortStreams();
    setPhase("idle");
    setSubmitError(
      "Stopped waiting for execution events. You can check and grade those jobs once they finish.",
    );
  }, [abortStreams]);

  const runGrading = useCallback(
    async (exerciseId: string, jobIds: string[], token: string) => {
      setPhase("grading");
      setSubmitError(null);
      try {
        const graded = await gradeCodingExercise(exerciseId, jobIds, token);
        setActiveSubmission(graded);
        setPendingGradeJobIds(null);
        setPhase("idle");
        void refreshSubmissions(exerciseId);
      } catch (err) {
        const info = describeSubmissionError(err);
        if (info.authExpired) {
          clearSession();
        }
        if (err instanceof ApiError && err.status === 409) {
          setPendingGradeJobIds(jobIds);
        }
        setSubmitError(info.message);
        setPhase("idle");
      }
    },
    [clearSession, refreshSubmissions],
  );

  const handleRetryGrade = useCallback(() => {
    if (!detail || !pendingGradeJobIds || !csrfToken || phase !== "idle")
      return;
    void runGrading(detail.id, pendingGradeJobIds, csrfToken);
  }, [detail, pendingGradeJobIds, csrfToken, phase, runGrading]);

  const executionEnabled = Boolean(
    detail?.execution_enabled && !serverReportedDisabled,
  );
  const isBusy = phase !== "idle";

  const handleSubmit = useCallback(async () => {
    if (!detail || !executionEnabled || isBusy) return;
    if (!user || !csrfToken) {
      setSubmitError("Sign in to submit your code for grading.");
      return;
    }
    if (!code.trim()) {
      setSubmitError("Write your Python solution before submitting.");
      return;
    }

    abortStreams();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setPhase("submitting");
    setSubmitError(null);
    setPendingGradeJobIds(null);
    setJobProgress([]);

    let accepted: CodingExerciseSubmitAccepted;
    try {
      accepted = await submitCodingExercise(detail.id, code, csrfToken);
    } catch (err) {
      if (controller.signal.aborted) return;
      const info = describeSubmissionError(err);
      if (info.authExpired) clearSession();
      if (info.executionDisabled) setServerReportedDisabled(true);
      setSubmitError(info.message);
      setPhase("idle");
      streamAbortRef.current = null;
      return;
    }

    if (controller.signal.aborted) {
      setPhase("idle");
      return;
    }

    const totalJobs = accepted.job_ids.length;
    const initialProgress: JobProgressItem[] = accepted.job_ids.map(
      (jobId, idx) => ({
        jobId,
        label: `Test ${idx + 1}`,
        status: "queued",
        terminal: false,
      }),
    );
    setJobProgress(initialProgress);
    setPendingGradeJobIds(accepted.job_ids);
    setPhase("streaming");

    const sawTerminal = new Array<boolean>(totalJobs).fill(false);
    let authExpiredDuringStream = false;
    let streamErrorMessage: string | null = null;
    let nextIndex = 0;

    async function runStreamWorker() {
      while (!controller.signal.aborted) {
        const idx = nextIndex;
        nextIndex += 1;
        if (idx >= totalJobs) return;
        const jobId = accepted.job_ids[idx]!;

        await subscribeExecutionEvents(
          jobId,
          {
            onConnectionState: (connState) => {
              if (connState === "connecting" || connState === "reconnecting") {
                setJobProgress((prev) =>
                  prev.map((item, i) =>
                    i === idx && !item.terminal
                      ? { ...item, status: "connecting" }
                      : item,
                  ),
                );
              }
            },
            onEvent: (ev) => {
              if (ev.event === "status" || ev.event === "terminal") {
                const rawStatus = ev.data.status;
                const isTerm = ev.event === "terminal";
                if (isTerm) sawTerminal[idx] = true;
                setJobProgress((prev) =>
                  prev.map((item, i) =>
                    i === idx
                      ? {
                          ...item,
                          status: isExecutionStatus(rawStatus)
                            ? rawStatus
                            : item.status,
                          terminal: isTerm || item.terminal,
                        }
                      : item,
                  ),
                );
              }
            },
            onAuthExpired: () => {
              authExpiredDuringStream = true;
              streamErrorMessage =
                "Your session expired while waiting for test execution.";
              controller.abort();
            },
            onError: (err) => {
              if (err.status === 401) {
                authExpiredDuringStream = true;
              }
              streamErrorMessage =
                streamErrorMessage ?? describeSubmissionError(err).message;
              setJobProgress((prev) =>
                prev.map((item, i) =>
                  i === idx && !item.terminal
                    ? { ...item, status: "error" }
                    : item,
                ),
              );
            },
          },
          { signal: controller.signal, maxReconnects: 4 },
        );
      }
    }

    const workerCount = Math.min(MAX_CONCURRENT_SSE_STREAMS, totalJobs);
    await Promise.all(
      Array.from({ length: workerCount }, () => runStreamWorker()),
    );

    if (streamAbortRef.current === controller) {
      streamAbortRef.current = null;
    }

    if (authExpiredDuringStream) {
      clearSession();
      setSubmitError(
        streamErrorMessage ??
          "Your session expired. Sign in again to continue.",
      );
      setPhase("idle");
      return;
    }

    if (controller.signal.aborted) {
      // User cancelled or component unmounted/switched exercise.
      return;
    }

    const allTerminal = sawTerminal.every(Boolean);
    if (!allTerminal) {
      setSubmitError(
        streamErrorMessage ??
          "Could not confirm terminal status for all test jobs. Use Check & Grade once execution completes.",
      );
      setPhase("idle");
      return;
    }

    await runGrading(detail.id, accepted.job_ids, csrfToken);
  }, [
    detail,
    executionEnabled,
    isBusy,
    user,
    csrfToken,
    code,
    abortStreams,
    clearSession,
    runGrading,
  ]);

  // Keep non-coding topics spotless: render nothing while checking or when none exist.
  if (listState === "loading") return null;

  if (listState === "error") {
    return (
      <section
        className={styles.panel}
        aria-label="Coding exercises"
        data-testid="coding-exercise-error"
      >
        <div className="viz-error" role="alert">
          <span>{listError ?? "Could not load coding exercises."}</span>
          <button
            type="button"
            className={`action-button ${styles.compactButton}`}
            onClick={() => setListReloadTick((t) => t + 1)}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (exercises.length === 0) return null;

  const loginHref = `/login?next=${encodeURIComponent(`/learn/topics/${topicSlug}`)}`;
  const completedCount = jobProgress.filter((item) => item.terminal).length;
  const visibleHistory = user ? submissions : [];

  return (
    <section
      className={styles.panel}
      aria-labelledby="coding-exercise-heading"
      data-testid="coding-exercise-panel"
    >
      <div className={styles.sectionTop}>
        <p className={`eyebrow ${styles.eyebrowTight}`}>
          Graded Coding Exercise
        </p>
        {exercises.length > 1 && (
          <div
            className={styles.selectorRow}
            role="group"
            aria-label="Select coding exercise"
          >
            {exercises.map((ex, index) => {
              const active = ex.id === selectedId;
              return (
                <button
                  key={ex.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectExercise(ex.id)}
                  className={`${styles.selectorButton} ${active ? styles.selectorButtonActive : ""}`}
                >
                  {index + 1}. {ex.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {detailLoading && (
        <div className={styles.loadingBlock} aria-live="polite">
          <div className="skeleton-line skeleton-wide" />
          <div className="skeleton-line skeleton-narrow" />
        </div>
      )}

      {!detailLoading && detailError && (
        <div className="viz-error" role="alert">
          <span>{detailError}</span>
          {selectedId && (
            <button
              type="button"
              className={`action-button ${styles.compactButton}`}
              onClick={() => {
                const current = selectedId;
                setSelectedId(null);
                window.requestAnimationFrame(() => setSelectedId(current));
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {!detailLoading && detail && (
        <>
          <header className={styles.exerciseHeader}>
            <div className={styles.titleRow}>
              <h2 id="coding-exercise-heading" className={styles.title}>
                {detail.title}
              </h2>
              {detail.is_demo && (
                <span className="meta-pill meta-pill-demo">Demo Exercise</span>
              )}
            </div>

            <div className={styles.metaRow}>
              <span className={styles.monoPill}>python</span>
              <span className={styles.monoPill}>
                compare: {formatComparisonMode(detail.comparison_mode)}
              </span>
              <span className={styles.monoPill}>
                time: {detail.time_limit_ms} ms
              </span>
              <span className={styles.monoPill}>
                memory: {detail.memory_limit_mib} MiB
              </span>
              <span className={styles.lockedBadge}>
                {detail.hidden_test_count} Hidden Grading{" "}
                {detail.hidden_test_count === 1 ? "Test" : "Tests"} (inputs
                &amp; expected outputs stay server-side)
              </span>
            </div>

            <p className={styles.promptBlock}>{detail.prompt}</p>
          </header>

          {!executionEnabled && (
            <div
              className={styles.safetyBanner}
              role="status"
              data-testid="execution-disabled-banner"
            >
              <p className={styles.safetyTitle}>
                Fail-Closed Safety Gate · Execution Disabled
              </p>
              <p className={styles.safetyCopy}>
                Code execution is currently disabled pending a hardened
                production runtime (gVisor / Firecracker / Kata). You can
                inspect the prompt, sample tests, and starter code below, but
                submissions remain disabled until an isolated runtime is
                enabled.
              </p>
            </div>
          )}

          {detail.sample_tests.length > 0 && (
            <div className={styles.subSection}>
              <div className={styles.subHeadingRow}>
                <h3 className={styles.subHeading}>Visible Sample Tests</h3>
                <span
                  className="muted-inline mono"
                  style={{ fontSize: "0.75rem" }}
                >
                  {detail.sample_tests.length} public ·{" "}
                  {detail.hidden_test_count} hidden
                </span>
              </div>
              <div className={styles.tableWrap}>
                <table className={`comparison-table ${styles.sampleTable}`}>
                  <thead>
                    <tr>
                      <th scope="col">Label</th>
                      <th scope="col">stdin</th>
                      <th scope="col">Expected stdout</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.sample_tests.map((tc) => (
                      <tr key={`${tc.sequence_order}-${tc.label}`}>
                        <td>{tc.label}</td>
                        <td>
                          {tc.stdin_text.length > 0 ? (
                            <pre className={styles.preCell}>
                              {tc.stdin_text}
                            </pre>
                          ) : (
                            <span className={styles.emptyValue}>(empty)</span>
                          )}
                        </td>
                        <td>
                          {tc.expected_output.length > 0 ? (
                            <pre className={styles.preCell}>
                              {tc.expected_output}
                            </pre>
                          ) : (
                            <span className={styles.emptyValue}>(empty)</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className={styles.editorShell}>
            <div className={styles.editorToolbar}>
              <span className={styles.editorLabel}>solution.py · Python 3</span>
              <div className={styles.editorActions}>
                <button
                  type="button"
                  className={`action-button ${styles.compactButton}`}
                  onClick={handleResetStarter}
                  disabled={isBusy || code === detail.starter_code}
                >
                  Reset to Starter
                </button>
              </div>
            </div>

            <div className={styles.editorFrame}>
              <CodeEditor
                value={code}
                onChange={setCode}
                activeLine={null}
                breakpoints={breakpoints}
                onToggleBreakpoint={handleToggleBreakpoint}
                onRunShortcut={
                  executionEnabled && user && !isBusy
                    ? () => void handleSubmit()
                    : undefined
                }
                ariaLabel={`Python solution editor for ${detail.title}`}
              />
            </div>

            <div className={styles.submitBar}>
              <p className={styles.submitHint}>
                Grading compares raw stdout on the server only; trace steps are
                never consulted.
              </p>
              <div className={styles.submitButtons}>
                {phase === "streaming" && (
                  <button
                    type="button"
                    className="action-button"
                    onClick={handleCancelWait}
                  >
                    Stop Waiting
                  </button>
                )}

                {!authLoading && !user ? (
                  <Link
                    href={loginHref}
                    className="action-button action-primary"
                  >
                    Sign in to Submit
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="action-button action-primary"
                    onClick={() => void handleSubmit()}
                    disabled={
                      authLoading || !executionEnabled || isBusy || !csrfToken
                    }
                    title={
                      !executionEnabled
                        ? "Disabled until a hardened execution runtime is enabled"
                        : undefined
                    }
                    data-testid="coding-submit-button"
                  >
                    {phase === "submitting"
                      ? "Enqueuing tests..."
                      : phase === "streaming"
                        ? `Running (${completedCount}/${jobProgress.length})...`
                        : phase === "grading"
                          ? "Grading stdout..."
                          : "Submit Solution"}
                  </button>
                )}
              </div>
            </div>
          </div>

          {jobProgress.length > 0 && phase !== "idle" && (
            <div className={styles.progressPanel} aria-live="polite">
              <div className={styles.progressHeader}>
                <span>
                  {phase === "grading"
                    ? "All test jobs reached a terminal state. Grading raw stdout on the server..."
                    : `Streaming test execution via SSE (${completedCount} of ${jobProgress.length} finished)`}
                </span>
              </div>
              <div className={styles.jobGrid}>
                {jobProgress.map((item) => (
                  <span key={item.jobId} className={jobChipClass(item)}>
                    {item.label}: {JOB_STATUS_LABELS[item.status]}
                  </span>
                ))}
              </div>
            </div>
          )}

          {submitError && (
            <div className="viz-error" role="alert">
              <span>{submitError}</span>
              <div className={styles.errorActions}>
                {pendingGradeJobIds && user && csrfToken && !isBusy && (
                  <button
                    type="button"
                    className={`action-button ${styles.compactButton}`}
                    onClick={handleRetryGrade}
                  >
                    Check &amp; Grade Results
                  </button>
                )}
                {!user && (
                  <Link
                    href={loginHref}
                    className={`action-button ${styles.compactButton}`}
                  >
                    Sign in
                  </Link>
                )}
              </div>
            </div>
          )}

          {activeSubmission && (
            <div
              className={styles.resultPanel}
              aria-live="polite"
              data-testid="coding-submission-result"
            >
              <div className={styles.resultHeader}>
                <div className={styles.resultSummary}>
                  <span className={styles.scoreText}>
                    {activeSubmission.passed_count} /{" "}
                    {activeSubmission.total_count} passed
                  </span>
                  <span
                    className={
                      activeSubmission.all_passed
                        ? styles.badgePass
                        : styles.badgeFail
                    }
                  >
                    {activeSubmission.all_passed
                      ? "All Passed"
                      : "Tests Failed"}
                  </span>
                </div>
                <span className={styles.resultTimestamp}>
                  {formatTimestamp(activeSubmission.submitted_at)}
                </span>
              </div>

              <div className={styles.resultCards}>
                {activeSubmission.test_results.map((res, idx) => (
                  <TestResultCard
                    key={`${activeSubmission.submission_id}-${idx}-${res.label}`}
                    result={res}
                  />
                ))}
              </div>
            </div>
          )}

          <div className={styles.subSection}>
            <div className={styles.subHeadingRow}>
              <h3 className={styles.subHeading}>Submission History</h3>
              {user && visibleHistory.length > 0 && (
                <span
                  className="muted-inline mono"
                  style={{ fontSize: "0.75rem" }}
                >
                  {visibleHistory.length}{" "}
                  {visibleHistory.length === 1 ? "submission" : "submissions"}
                </span>
              )}
            </div>

            {!user && !authLoading ? (
              <div className="empty-state">
                <p className="muted-note" style={{ marginTop: 0 }}>
                  <Link href={loginHref} className="inline-link">
                    Sign in
                  </Link>{" "}
                  to submit solutions and view your redacted grading history.
                </p>
              </div>
            ) : historyLoading ? (
              <div className={styles.loadingBlock} aria-live="polite">
                <div className="skeleton-line skeleton-narrow" />
              </div>
            ) : historyError ? (
              <div className="viz-error" role="alert">
                <span>{historyError}</span>
                <button
                  type="button"
                  className={`action-button ${styles.compactButton}`}
                  onClick={() => void refreshSubmissions(detail.id)}
                >
                  Retry
                </button>
              </div>
            ) : visibleHistory.length === 0 ? (
              <div className="empty-state">
                <p className="muted-note" style={{ marginTop: 0 }}>
                  No submissions recorded for this exercise yet.
                </p>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={`comparison-table ${styles.sampleTable}`}>
                  <thead>
                    <tr>
                      <th scope="col">Submitted</th>
                      <th scope="col">Status</th>
                      <th scope="col">Score</th>
                      <th scope="col">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleHistory.map((sub) => {
                      const isCurrent =
                        activeSubmission?.submission_id === sub.submission_id;
                      return (
                        <tr key={sub.submission_id}>
                          <td className="mono" style={{ fontSize: "0.8rem" }}>
                            {formatTimestamp(sub.submitted_at)}
                          </td>
                          <td>
                            <span
                              className={
                                sub.all_passed
                                  ? styles.badgePass
                                  : styles.badgeFail
                              }
                            >
                              {sub.all_passed ? "All Passed" : "Tests Failed"}
                            </span>
                          </td>
                          <td className="mono">
                            {sub.passed_count} / {sub.total_count}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`action-button ${styles.compactButton}`}
                              onClick={() => setActiveSubmission(sub)}
                              aria-pressed={isCurrent}
                            >
                              {isCurrent ? "Viewing" : "Inspect"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

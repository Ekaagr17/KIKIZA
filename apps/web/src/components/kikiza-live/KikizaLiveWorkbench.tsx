"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ExecutionJobDetail,
  ExecutionMode,
  ExecutionStatus,
  TopicDetailResponse,
} from "@kikiza/contracts";
import { useAuth } from "@/components/AuthProvider";
import { CallStackPanel } from "@/components/kikiza-live/CallStackPanel";
import { CodeEditor } from "@/components/kikiza-live/CodeEditor";
import { MemoryCanvas } from "@/components/kikiza-live/MemoryCanvas";
import { VariableInspector } from "@/components/kikiza-live/VariableInspector";
import { PokedexLensStrip } from "@/components/pokedex/PokedexPrimitives";
import { ApiError } from "@/lib/api";
import {
  cancelExecutionJob,
  fetchExecutionJob,
  submitExecutionJob,
  subscribeExecutionEvents,
  TERMINAL_EXECUTION_STATUSES,
} from "@/lib/execution-api";
import {
  LANGUAGE_META_BY_ID,
  LANGUAGE_STARTERS,
  resolveKikizaLiveConfig,
  WORKBENCH_LANGUAGES,
  type WorkbenchLanguage,
} from "@/lib/kikiza-live-starter";
import { runInBrowserSandbox } from "@/lib/local-runner/browserRunner";
import type { TopicCodeChallenge } from "@/lib/simulations/topic-blueprints";
import {
  comparePrediction,
  sanitizeUntrustedText,
} from "@/lib/sanitize-output";
import {
  continueToBreakpoint,
  diffChangedLocals,
  parseExecutionTrace,
  stepBackward,
  stepForward,
  stepInto,
  stepOut,
  stepOver,
} from "@/lib/trace-replay";

const CODE_STORAGE_PREFIX = "kikiza-live-code:";
const PRED_STORAGE_PREFIX = "kikiza-live-pred:";
const ACTIVE_JOB_PREFIX = "kikiza-live-job:";

const STATUS_LABELS: Record<ExecutionStatus, string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
  timed_out: "Timed out",
  memory_limit_exceeded: "Memory limit",
  output_truncated: "Output truncated",
  trace_truncated: "Trace truncated",
  tracer_error: "Tracer error",
  sandbox_error: "Sandbox error",
  worker_unavailable: "Worker unavailable",
  cancelled: "Cancelled",
};

function readDraft(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeDraft(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in private mode.
  }
}

function readActiveJobId(slug: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(`${ACTIVE_JOB_PREFIX}${slug}`);
  } catch {
    return null;
  }
}

function writeActiveJobId(slug: string, jobId: string | null): void {
  try {
    if (jobId) {
      window.sessionStorage.setItem(`${ACTIVE_JOB_PREFIX}${slug}`, jobId);
    } else {
      window.sessionStorage.removeItem(`${ACTIVE_JOB_PREFIX}${slug}`);
    }
  } catch {
    // Ignore storage errors.
  }
}

function statusTone(status: ExecutionStatus | null): string {
  if (!status) return "idle";
  if (status === "succeeded") return "ok";
  if (status === "queued" || status === "running") return "active";
  if (
    status === "timed_out" ||
    status === "output_truncated" ||
    status === "trace_truncated" ||
    status === "cancelled" ||
    status === "worker_unavailable"
  ) {
    return "warn";
  }
  return "err";
}

export function KikizaLiveWorkbench({
  topic,
  defaultLanguage = "python",
  injectedChallenge = null,
}: {
  topic: TopicDetailResponse;
  defaultLanguage?: WorkbenchLanguage;
  injectedChallenge?: TopicCodeChallenge | null;
}) {
  const { user, csrfToken, isLoading: authLoading, clearSession } = useAuth();
  const lab = useMemo(() => resolveKikizaLiveConfig(topic), [topic]);

  const initialLang = injectedChallenge?.language ?? defaultLanguage;
  const [language, setLanguage] = useState<WorkbenchLanguage>(initialLang);
  const [code, setCode] = useState<string>(() =>
    injectedChallenge
      ? injectedChallenge.starterCode
      : defaultLanguage === "python"
        ? lab.starterCode
        : LANGUAGE_STARTERS[defaultLanguage].code,
  );
  const [stdinText, setStdinText] = useState<string>(lab.defaultStdin);
  const [predictionText, setPredictionText] = useState<string>(
    lab.defaultPrediction,
  );
  const [breakpoints, setBreakpoints] = useState<Set<number>>(() => new Set());
  const [selectedMode, setSelectedMode] = useState<ExecutionMode>("trace");
  const [engineMode, setEngineMode] = useState<"browser" | "remote">("browser");
  const [runtimeNote, setRuntimeNote] = useState<string | null>(null);
  const [demoModeActive, setDemoModeActive] = useState<boolean>(false);
  const [demoTraceRaw, setDemoTraceRaw] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [demoStdout, setDemoStdout] = useState<string>("");
  const [inspectorView, setInspectorView] = useState<
    "visual" | "tree" | "both"
  >("visual");
  const [selectedFrameIndex, setSelectedFrameIndex] = useState<number | null>(
    null,
  );

  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<ExecutionStatus | null>(null);
  const [jobDetail, setJobDetail] = useState<ExecutionJobDetail | null>(null);
  const [streamState, setStreamState] = useState<
    "idle" | "connecting" | "open" | "reconnecting" | "closed"
  >("idle");
  const [reconnectNotice, setReconnectNotice] = useState<string | null>(null);
  const [uiError, setUiError] = useState<string | null>(null);
  const [uiErrorStatus, setUiErrorStatus] = useState<number | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [busyCancel, setBusyCancel] = useState<boolean>(false);

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [bpNotice, setBpNotice] = useState<string | null>(null);

  const [showBrief, setShowBrief] = useState<boolean>(false);
  const [showRightPanel, setShowRightPanel] = useState<boolean>(true);
  const [showBottomPanel, setShowBottomPanel] = useState<boolean>(true);
  const [bottomTab, setBottomTab] = useState<"output" | "stdin" | "predict">(
    "output",
  );
  const [editorWidthPct, setEditorWidthPct] = useState<number>(52);

  const langMeta = LANGUAGE_META_BY_ID[language];

  const streamAbortRef = useRef<AbortController | null>(null);
  const isResizingRef = useRef<boolean>(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  // Hydrate unsaved code/prediction drafts (non-sensitive only).
  useEffect(() => {
    const savedCode = readDraft(`${CODE_STORAGE_PREFIX}${topic.slug}`);
    const savedPred = readDraft(`${PRED_STORAGE_PREFIX}${topic.slug}`);
    const raf = window.requestAnimationFrame(() => {
      if (savedCode !== null) setCode(savedCode);
      if (savedPred !== null) setPredictionText(savedPred);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [topic.slug]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (language === "python") {
        writeDraft(`${CODE_STORAGE_PREFIX}${topic.slug}`, code);
      } else {
        writeDraft(`${CODE_STORAGE_PREFIX}${topic.slug}:${language}`, code);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [topic.slug, language, code]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      writeDraft(`${PRED_STORAGE_PREFIX}${topic.slug}`, predictionText);
    }, 250);
    return () => window.clearTimeout(t);
  }, [topic.slug, predictionText]);

  const stopStream = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
  }, []);

  const attachToJobStream = useCallback(
    async (targetJobId: string) => {
      stopStream();
      const controller = new AbortController();
      streamAbortRef.current = controller;
      setReconnectNotice(null);

      await subscribeExecutionEvents(
        targetJobId,
        {
          onConnectionState: (st) => {
            if (!controller.signal.aborted) setStreamState(st);
          },
          onReconnect: (attempt, lastId) => {
            if (!controller.signal.aborted) {
              setReconnectNotice(
                `Reconnecting stream (attempt ${attempt}, Last-Event-ID: ${lastId})…`,
              );
            }
          },
          onAuthExpired: () => {
            clearSession();
            setUiError("Your session expired. Sign in again to run code.");
            setUiErrorStatus(401);
          },
          onError: (err) => {
            if (controller.signal.aborted) return;
            setUiError(err.message);
            setUiErrorStatus(err.status);
          },
          onEvent: (ev) => {
            if (controller.signal.aborted) return;
            const rawStatus = ev.data.status;
            if (ev.event === "trace_ready" || ev.event === "terminal") {
              // Fetch authoritative job detail WITHOUT tying it to the SSE reader abort
              // so closing the stream on terminal never cancels the final result fetch.
              fetchExecutionJob(targetJobId)
                .then((detail) => {
                  if (
                    streamAbortRef.current !== controller &&
                    controller.signal.aborted
                  ) {
                    return;
                  }
                  setJobDetail(detail);
                  setJobStatus(detail.status);
                  setStepIndex(0);
                  if (TERMINAL_EXECUTION_STATUSES.has(detail.status)) {
                    writeActiveJobId(topic.slug, null);
                    setReconnectNotice(null);
                  }
                })
                .catch((err) => {
                  if (controller.signal.aborted) return;
                  if (err instanceof ApiError && err.status === 401) {
                    clearSession();
                  }
                  setUiError(
                    err instanceof ApiError
                      ? err.message
                      : "Failed to load execution result.",
                  );
                });
            } else if (typeof rawStatus === "string") {
              setJobStatus(rawStatus as ExecutionStatus);
            }
          },
        },
        { signal: controller.signal },
      );
    },
    [stopStream, clearSession, topic.slug],
  );

  // Resume an active job across browser refresh using sessionStorage job_id (zero secrets stored).
  useEffect(() => {
    if (authLoading || !user) return;
    const activeId = readActiveJobId(topic.slug);
    if (!activeId) return;
    const controller = new AbortController();
    fetchExecutionJob(activeId, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setJobId(detail.id);
        setJobDetail(detail);
        setJobStatus(detail.status);
        setSelectedMode(detail.mode);
        if (TERMINAL_EXECUTION_STATUSES.has(detail.status)) {
          writeActiveJobId(topic.slug, null);
        } else {
          void attachToJobStream(detail.id);
        }
      })
      .catch(() => {
        writeActiveJobId(topic.slug, null);
      });
    return () => controller.abort();
  }, [authLoading, user, topic.slug, attachToJobStream]);

  // Tear down active SSE stream cleanly on unmount.
  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const activeTraceSource = demoModeActive
    ? demoTraceRaw
    : (jobDetail?.trace ?? null);
  const parsedTrace = useMemo(
    () => parseExecutionTrace(activeTraceSource),
    [activeTraceSource],
  );

  const safeStepIndex =
    parsedTrace && parsedTrace.steps.length > 0
      ? Math.min(stepIndex, parsedTrace.steps.length - 1)
      : 0;
  const currentStep = parsedTrace?.steps[safeStepIndex] ?? null;
  const prevStep =
    parsedTrace && safeStepIndex > 0
      ? (parsedTrace.steps[safeStepIndex - 1] ?? null)
      : null;
  const changedVars = useMemo(
    () => diffChangedLocals(prevStep, currentStep),
    [prevStep, currentStep],
  );

  // Play recorded trace steps smoothly (never re-executes student code).
  useEffect(() => {
    if (!isPlaying || !parsedTrace || parsedTrace.steps.length === 0) return;
    if (safeStepIndex >= parsedTrace.steps.length - 1) {
      const id = window.requestAnimationFrame(() => setIsPlaying(false));
      return () => window.cancelAnimationFrame(id);
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => {
        setStepIndex((prev) =>
          Math.min(prev + 1, parsedTrace.steps.length - 1),
        );
      },
      reduced ? 250 : 600,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, parsedTrace, safeStepIndex]);

  const isJobActive = jobStatus === "queued" || jobStatus === "running";

  const handleSubmit = useCallback(
    async (mode: "run" | "trace") => {
      if (isJobActive) return;
      setUiError(null);
      setUiErrorStatus(null);
      setBpNotice(null);
      setIsPlaying(false);
      setReconnectNotice(null);
      setRuntimeNote(null);
      setSelectedMode(mode);
      setDemoModeActive(false);
      setDemoTraceRaw(null);
      setDemoStdout("");
      setSelectedFrameIndex(null);

      if (!code.trim()) {
        setUiError(
          `Editor is empty. Write ${LANGUAGE_META_BY_ID[language].label} code before running.`,
        );
        setUiErrorStatus(400);
        return;
      }

      if (engineMode === "browser") {
        stopStream();
        setJobId(null);
        setJobDetail(null);
        setJobStatus("running");
        setStepIndex(0);
        setBottomTab("output");
        setShowBottomPanel(true);

        const localRes = await runInBrowserSandbox({
          language,
          mode,
          code,
          stdin: stdinText,
          onStatus: (msg) => setRuntimeNote(msg),
        });
        setRuntimeNote(null);
        setJobStatus(localRes.status);
        setJobDetail({
          id: `local-${Date.now()}`,
          language,
          mode,
          status: localRes.status,
          stdout: localRes.stdout,
          stderr: localRes.stderr,
          stdout_truncated: false,
          stderr_truncated: false,
          duration_ms: localRes.durationMs,
          error_summary: localRes.errorSummary,
          trace: localRes.trace,
          cancel_requested: false,
          created_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
        });
        if (localRes.status === "succeeded" && mode === "trace") {
          setShowRightPanel(true);
        }
        return;
      }

      if (!user || !csrfToken) {
        setUiError(
          `Sign in to run or trace ${LANGUAGE_META_BY_ID[language].label} code in the sandbox.`,
        );
        setUiErrorStatus(401);
        return;
      }

      stopStream();
      setJobDetail(null);
      setStepIndex(0);
      setBottomTab("output");
      setShowBottomPanel(true);

      try {
        const accepted = await submitExecutionJob(
          {
            language,
            mode,
            source_code: code,
            stdin_text: stdinText,
            topic_id: topic.id,
          },
          csrfToken,
        );
        setJobId(accepted.job_id);
        setJobStatus(accepted.status);

        if (TERMINAL_EXECUTION_STATUSES.has(accepted.status)) {
          writeActiveJobId(topic.slug, null);
          const detail = await fetchExecutionJob(accepted.job_id).catch(
            () => null,
          );
          if (detail) setJobDetail(detail);
          return;
        }

        writeActiveJobId(topic.slug, accepted.job_id);
        void attachToJobStream(accepted.job_id);
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) clearSession();
          setUiError(err.message);
          setUiErrorStatus(err.status);
        } else {
          setUiError("Could not submit execution job.");
          setUiErrorStatus(0);
        }
        setJobStatus(null);
      }
    },
    [
      isJobActive,
      engineMode,
      language,
      user,
      csrfToken,
      code,
      stdinText,
      topic.id,
      topic.slug,
      stopStream,
      attachToJobStream,
      clearSession,
    ],
  );

  function handleSelectLanguage(nextLang: WorkbenchLanguage) {
    if (nextLang === language) return;
    stopStream();
    setIsPlaying(false);
    setLanguage(nextLang);
    setDemoModeActive(false);
    setDemoTraceRaw(null);
    setDemoStdout("");
    setJobId(null);
    setJobStatus(null);
    setJobDetail(null);
    setStepIndex(0);
    setSelectedFrameIndex(null);
    setUiError(null);
    setUiErrorStatus(null);
    setBpNotice(null);
    setBreakpoints(new Set());

    const draftKey =
      nextLang === "python"
        ? `${CODE_STORAGE_PREFIX}${topic.slug}`
        : `${CODE_STORAGE_PREFIX}${topic.slug}:${nextLang}`;
    const saved = readDraft(draftKey);
    const preset = LANGUAGE_STARTERS[nextLang];
    setCode(saved !== null && saved.trim() ? saved : preset.code);
    setPredictionText(preset.defaultPrediction);
  }

  function handleDemoTrace() {
    if (isJobActive) return;
    stopStream();
    setIsPlaying(false);
    setUiError(null);
    setUiErrorStatus(null);
    setReconnectNotice(null);
    setBpNotice(null);
    setJobDetail(null);
    setJobStatus(null);
    setJobId(null);
    setSelectedMode("trace");
    const preset = LANGUAGE_STARTERS[language];
    setCode(preset.code);
    setPredictionText(preset.defaultPrediction);
    setDemoTraceRaw(preset.demoTrace);
    setDemoStdout(preset.demoStdout);
    setDemoModeActive(true);
    setStepIndex(0);
    setSelectedFrameIndex(null);
    setShowRightPanel(true);
    setShowBottomPanel(true);
    setBottomTab("output");
  }

  async function handleStop() {
    if (!jobId || !csrfToken || !isJobActive) return;
    setBusyCancel(true);
    setUiError(null);
    try {
      const updated = await cancelExecutionJob(jobId, csrfToken);
      setJobDetail(updated);
      setJobStatus(updated.status);
      if (TERMINAL_EXECUTION_STATUSES.has(updated.status)) {
        stopStream();
        writeActiveJobId(topic.slug, null);
      }
    } catch (err) {
      setUiError(
        err instanceof ApiError ? err.message : "Failed to cancel execution.",
      );
    } finally {
      setBusyCancel(false);
    }
  }

  function handleResetCode() {
    setCode(
      language === "python"
        ? lab.starterCode
        : LANGUAGE_STARTERS[language].code,
    );
    setUiError(null);
    setStepIndex(0);
    setSelectedFrameIndex(null);
    setIsPlaying(false);
  }

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyNote("Copied");
      window.setTimeout(() => setCopyNote(null), 1600);
    } catch {
      setCopyNote("Copy failed");
    }
  }

  function handleClearOutput() {
    stopStream();
    setJobId(null);
    setJobStatus(null);
    setJobDetail(null);
    setDemoModeActive(false);
    setDemoTraceRaw(null);
    setDemoStdout("");
    setStepIndex(0);
    setSelectedFrameIndex(null);
    setIsPlaying(false);
    setUiError(null);
    setUiErrorStatus(null);
    setReconnectNotice(null);
    setBpNotice(null);
    writeActiveJobId(topic.slug, null);
  }

  function handleToggleBreakpoint(line: number) {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  }

  function handleContinueBreakpoint() {
    if (!parsedTrace || parsedTrace.steps.length === 0) return;
    setIsPlaying(false);
    const res = continueToBreakpoint(parsedTrace, safeStepIndex, breakpoints);
    setStepIndex(res.nextIndex);
    setBpNotice(
      res.hitBreakpoint
        ? `Stopped at recorded breakpoint on line ${parsedTrace.steps[res.nextIndex]?.line}.`
        : "No further breakpoint hit in recorded trace.",
    );
  }

  // Desktop split resizer pointer handlers.
  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    isResizingRef.current = true;
    const onMove = (ev: PointerEvent) => {
      if (!isResizingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setEditorWidthPct(Math.max(40, Math.min(80, Math.round(pct))));
    };
    const onUp = () => {
      isResizingRef.current = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // Sanitize all untrusted output streams strictly as plain text.
  const effectiveStdout = demoModeActive
    ? demoStdout
    : (jobDetail?.stdout ?? "");
  const safeStdout = useMemo(
    () => sanitizeUntrustedText(effectiveStdout),
    [effectiveStdout],
  );
  const safeStderr = useMemo(
    () => sanitizeUntrustedText(jobDetail?.stderr ?? ""),
    [jobDetail?.stderr],
  );
  const safeErrorType = useMemo(
    () =>
      sanitizeUntrustedText(jobDetail?.error_summary?.type ?? "", {
        preserveNewlines: false,
        maxBytes: 256,
      }).text,
    [jobDetail?.error_summary],
  );
  const safeErrorMsg = useMemo(
    () =>
      sanitizeUntrustedText(jobDetail?.error_summary?.message ?? "", {
        preserveNewlines: true,
        maxBytes: 1024,
      }).text,
    [jobDetail?.error_summary],
  );

  const predictionResult = useMemo(() => {
    if (demoModeActive) {
      return comparePrediction(predictionText, demoStdout);
    }
    if (!jobDetail || !TERMINAL_EXECUTION_STATUSES.has(jobDetail.status)) {
      return null;
    }
    if (
      jobDetail.status === "worker_unavailable" ||
      jobDetail.status === "cancelled"
    ) {
      return null;
    }
    return comparePrediction(predictionText, jobDetail.stdout);
  }, [demoModeActive, demoStdout, jobDetail, predictionText]);

  const hasTraceSteps = (parsedTrace?.steps.length ?? 0) > 0;
  const activeLine = currentStep?.line ?? null;
  const tone = statusTone(jobStatus);

  return (
    <section
      className="live-shell"
      aria-label="KIKIZA LIVE Python Workbench"
      data-testid="kikiza-live-workbench"
    >
      {/* Top Toolbar */}
      <div className="live-topbar">
        <div className="live-topbar-title">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "0.25rem",
            }}
          >
            <PokedexLensStrip size="sm" />
            <span className="live-label" style={{ marginBottom: 0 }}>
              KIKIZA LIVE · {langMeta.label}
            </span>
          </div>
          <h2 className="live-heading">
            {injectedChallenge ? injectedChallenge.title : lab.title}
          </h2>
          {injectedChallenge && (
            <p
              style={{
                margin: "0.2rem 0 0",
                fontSize: "0.82rem",
                color: "#8e8e93",
              }}
            >
              {injectedChallenge.prompt}
            </p>
          )}
        </div>

        <div
          className="live-toolbar"
          role="toolbar"
          aria-label="Execution controls"
        >
          <button
            type="button"
            className="action-button action-primary live-btn"
            disabled={isJobActive}
            onClick={() => void handleSubmit("run")}
          >
            Run
          </button>
          <button
            type="button"
            className="action-button live-btn live-btn-trace"
            disabled={isJobActive}
            onClick={() => void handleSubmit("trace")}
          >
            Trace
          </button>
          <button
            type="button"
            className="action-button live-btn live-btn-demo"
            disabled={isJobActive}
            onClick={handleDemoTrace}
            title="Step through a built-in client-side trace with Visual Memory & Pointer Arrows (works offline)"
          >
            Demo Trace
          </button>
          <button
            type="button"
            className="action-button live-btn"
            disabled={!isJobActive || busyCancel}
            onClick={() => void handleStop()}
          >
            Stop
          </button>
          <button
            type="button"
            className="action-button live-btn"
            onClick={handleResetCode}
          >
            Reset
          </button>
          <button
            type="button"
            className="action-button live-btn"
            onClick={() => void handleCopyCode()}
          >
            {copyNote ?? "Copy"}
          </button>
          <button
            type="button"
            className="action-button live-btn"
            onClick={() => setCode("")}
          >
            Clear editor
          </button>
          <button
            type="button"
            className="action-button live-btn"
            onClick={handleClearOutput}
          >
            Clear output
          </button>
        </div>
      </div>

      {/* Status & Panel Toggles Strip */}
      <div className="live-status-strip">
        <div className="live-status-items">
          <span
            className={`live-status-pill live-tone-${demoModeActive ? "active" : jobStatus ? tone : engineMode === "browser" ? "ok" : "idle"}`}
            role="status"
            aria-live="polite"
            data-testid="execution-status-pill"
          >
            {demoModeActive
              ? "Demo trace"
              : runtimeNote
                ? runtimeNote
                : jobStatus
                  ? STATUS_LABELS[jobStatus]
                  : engineMode === "browser"
                    ? "Browser Sandbox Ready · Local WASM/JS Engine"
                    : "Ready"}
          </span>
          <div
            className="live-lang-switcher"
            role="group"
            aria-label="Execution engine"
          >
            <button
              type="button"
              className={
                engineMode === "browser"
                  ? "live-lang-btn live-lang-btn-active"
                  : "live-lang-btn"
              }
              aria-pressed={engineMode === "browser"}
              onClick={() => {
                setEngineMode("browser");
                setJobStatus(null);
                setUiError(null);
                setUiErrorStatus(null);
              }}
            >
              Local
            </button>
            <button
              type="button"
              className={
                engineMode === "remote"
                  ? "live-lang-btn live-lang-btn-active"
                  : "live-lang-btn"
              }
              aria-pressed={engineMode === "remote"}
              onClick={() => {
                setEngineMode("remote");
                setJobStatus(null);
                setUiError(null);
                setUiErrorStatus(null);
              }}
            >
              Server
            </button>
          </div>
          <div
            className="live-lang-switcher"
            role="group"
            aria-label="Programming language"
          >
            {WORKBENCH_LANGUAGES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={
                  language === item.id
                    ? "live-lang-btn live-lang-btn-active"
                    : "live-lang-btn"
                }
                aria-pressed={language === item.id}
                onClick={() => handleSelectLanguage(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="live-meta mono">mode: {selectedMode}</span>
          {jobDetail?.duration_ms !== null &&
            jobDetail?.duration_ms !== undefined && (
              <span className="live-meta mono">{jobDetail.duration_ms} ms</span>
            )}
          {streamState !== "idle" && streamState !== "closed" && (
            <span className="live-meta mono">stream: {streamState}</span>
          )}
          {breakpoints.size > 0 && (
            <span className="live-meta mono">
              {breakpoints.size} breakpoint{breakpoints.size === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <div className="live-panel-toggles">
          <button
            type="button"
            className="live-toggle-btn"
            aria-pressed={showBrief}
            onClick={() => setShowBrief((v) => !v)}
          >
            Brief
          </button>
          <button
            type="button"
            className="live-toggle-btn"
            aria-pressed={showRightPanel}
            onClick={() => setShowRightPanel((v) => !v)}
          >
            Inspector
          </button>
          <button
            type="button"
            className="live-toggle-btn"
            aria-pressed={showBottomPanel}
            onClick={() => setShowBottomPanel((v) => !v)}
          >
            Output
          </button>
        </div>
      </div>

      {/* Notices & Errors */}
      {engineMode === "remote" && !authLoading && !user && (
        <div className="live-notice live-notice-warn" role="note">
          Sign in to submit {langMeta.label} code to the isolated server
          sandbox.{" "}
          <Link
            href={`/login?next=${encodeURIComponent(`/learn/topics/${topic.slug}`)}`}
            className="inline-link"
          >
            Sign in →
          </Link>
        </div>
      )}

      {jobStatus === "worker_unavailable" && !uiError && (
        <div className="live-notice live-notice-warn" role="alert">
          Live compiler worker offline — KIKIZA fails closed and never runs
          student code inside the API or on your host machine. Click{" "}
          <strong>Demo Trace</strong> to step through memory locally, or start
          the sandbox worker coordinator.
        </div>
      )}

      {uiError && (
        <div
          className={
            uiErrorStatus === 503
              ? "live-notice live-notice-warn"
              : "live-notice live-notice-err"
          }
          role="alert"
        >
          <strong>
            {uiErrorStatus === 503
              ? "Live compiler worker offline —"
              : uiErrorStatus === 401
                ? "Authentication required:"
                : "Execution error:"}
          </strong>{" "}
          <span>
            {uiErrorStatus === 503
              ? "KIKIZA fails closed without the sandbox worker. Click Demo Trace to step through memory locally."
              : sanitizeUntrustedText(uiError, { preserveNewlines: false })
                  .text}
          </span>
          {uiErrorStatus === 401 && (
            <>
              {" "}
              <Link
                href={`/login?next=${encodeURIComponent(`/learn/topics/${topic.slug}`)}`}
                className="inline-link"
              >
                Sign in again
              </Link>
            </>
          )}
        </div>
      )}

      {reconnectNotice && (
        <div className="live-notice live-notice-info" role="status">
          {reconnectNotice}
        </div>
      )}

      {/* Collapsible Problem Brief */}
      {showBrief && (
        <div className="live-brief">
          <p className="live-brief-copy">{lab.problemStatement}</p>
          <div className="live-brief-cols">
            {lab.constraints.length > 0 && (
              <div>
                <h3 className="live-subhead">Constraints</h3>
                <ul className="live-brief-list">
                  {lab.constraints.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
            {lab.examples.length > 0 && (
              <div>
                <h3 className="live-subhead">Examples</h3>
                <ul className="live-brief-list">
                  {lab.examples.map((ex, i) => (
                    <li key={i} className="mono live-example-line">
                      In: {ex.input} → Out: {ex.output}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Editor (left, largest) + Variables & Call Stack (right) */}
      <div
        ref={splitContainerRef}
        className={
          showRightPanel ? "live-main-grid" : "live-main-grid live-main-solo"
        }
        style={
          showRightPanel
            ? ({
                "--editor-col": `${editorWidthPct}%`,
              } as React.CSSProperties)
            : undefined
        }
      >
        <div className="live-editor-pane">
          <div className="live-pane-header">
            <span className="mono">{langMeta.fileName}</span>
            <span className="live-hint">
              {langMeta.liveExecutionSupported
                ? "Click gutter to toggle breakpoint · Ctrl/⌘+Enter Run · Shift+Ctrl/⌘+Enter Trace"
                : "Built-in Demo Trace ready · live sandbox execution coming soon"}
            </span>
          </div>
          <div className="live-editor-frame">
            <CodeEditor
              value={code}
              onChange={setCode}
              activeLine={activeLine}
              breakpoints={breakpoints}
              onToggleBreakpoint={handleToggleBreakpoint}
              onRunShortcut={() => void handleSubmit("run")}
              onTraceShortcut={() => void handleSubmit("trace")}
              language={language}
              ariaLabel={langMeta.editorAriaLabel}
            />
          </div>
        </div>

        {showRightPanel && (
          <>
            <div
              className="live-splitter"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize editor and inspector panels"
              onPointerDown={startResize}
            />
            <aside
              className="live-inspector-pane"
              aria-label="Debugger inspector"
            >
              <div className="live-pane-header">
                <div
                  className="live-view-toggle"
                  role="group"
                  aria-label="Inspector view mode"
                >
                  <button
                    type="button"
                    className={
                      inspectorView === "visual"
                        ? "live-view-btn live-view-btn-active"
                        : "live-view-btn"
                    }
                    aria-pressed={inspectorView === "visual"}
                    onClick={() => setInspectorView("visual")}
                  >
                    Visual Memory Graph
                  </button>
                  <button
                    type="button"
                    className={
                      inspectorView === "tree"
                        ? "live-view-btn live-view-btn-active"
                        : "live-view-btn"
                    }
                    aria-pressed={inspectorView === "tree"}
                    onClick={() => setInspectorView("tree")}
                  >
                    Tree Inspector
                  </button>
                  <button
                    type="button"
                    className={
                      inspectorView === "both"
                        ? "live-view-btn live-view-btn-active"
                        : "live-view-btn"
                    }
                    aria-pressed={inspectorView === "both"}
                    onClick={() => setInspectorView("both")}
                  >
                    Split
                  </button>
                </div>
                {currentStep && (
                  <span className="mono live-hint">
                    step {safeStepIndex + 1}/{parsedTrace?.steps.length ?? 0} ·
                    line {currentStep.line}
                  </span>
                )}
              </div>

              {(inspectorView === "visual" || inspectorView === "both") && (
                <div className="live-inspector-section live-inspector-mem">
                  <div className="live-inspector-body live-mem-body">
                    <MemoryCanvas
                      step={currentStep}
                      prevStep={prevStep}
                      selectedFrameIndex={selectedFrameIndex}
                      onSelectFrame={setSelectedFrameIndex}
                    />
                  </div>
                </div>
              )}

              {(inspectorView === "tree" || inspectorView === "both") && (
                <>
                  <div className="live-inspector-section">
                    <div className="live-pane-header">
                      <span>Variables</span>
                      {currentStep && (
                        <span className="mono live-hint">
                          frame{" "}
                          {selectedFrameIndex !== null &&
                          selectedFrameIndex < currentStep.frames.length
                            ? currentStep.frames[selectedFrameIndex]?.name
                            : currentStep.frames[currentStep.frames.length - 1]
                                ?.name}
                        </span>
                      )}
                    </div>
                    <div className="live-inspector-body">
                      <VariableInspector
                        step={currentStep}
                        changedNames={changedVars}
                        selectedFrameIndex={selectedFrameIndex}
                      />
                    </div>
                  </div>

                  <div className="live-inspector-section">
                    <div className="live-pane-header">
                      <span>Call Stack</span>
                      {currentStep && (
                        <span className="mono live-hint">
                          depth {currentStep.depth}
                        </span>
                      )}
                    </div>
                    <div className="live-inspector-body">
                      <CallStackPanel
                        step={currentStep}
                        selectedFrameIndex={selectedFrameIndex}
                        onSelectFrame={setSelectedFrameIndex}
                      />
                    </div>
                  </div>
                </>
              )}
            </aside>
          </>
        )}
      </div>

      {/* Bottom Panel: Debugger Timeline + Output / Stdin / Predict */}
      {showBottomPanel && (
        <div className="live-bottom-pane">
          {/* Trace Replay Debugger Controls */}
          <div className="live-debugger-bar">
            <div
              className="live-dbg-buttons"
              role="group"
              aria-label="Trace replay debugger controls"
            >
              <button
                type="button"
                className="dbg-btn"
                disabled={!hasTraceSteps || safeStepIndex <= 0}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(0);
                }}
              >
                Reset
              </button>
              <button
                type="button"
                className="dbg-btn"
                disabled={!hasTraceSteps || safeStepIndex <= 0}
                onClick={() => {
                  setIsPlaying(false);
                  if (parsedTrace) {
                    setStepIndex(stepBackward(parsedTrace, safeStepIndex));
                  }
                }}
              >
                ← Back
              </button>
              <button
                type="button"
                className="dbg-btn dbg-btn-primary"
                disabled={!hasTraceSteps}
                onClick={() => {
                  if (!parsedTrace) return;
                  if (safeStepIndex >= parsedTrace.steps.length - 1) {
                    setStepIndex(0);
                  }
                  setIsPlaying((p) => !p);
                }}
              >
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                className="dbg-btn"
                disabled={
                  !hasTraceSteps ||
                  safeStepIndex >= (parsedTrace?.steps.length ?? 1) - 1
                }
                onClick={() => {
                  setIsPlaying(false);
                  if (parsedTrace) {
                    setStepIndex(stepForward(parsedTrace, safeStepIndex));
                  }
                }}
              >
                Step →
              </button>
              <button
                type="button"
                className="dbg-btn"
                disabled={
                  !hasTraceSteps ||
                  safeStepIndex >= (parsedTrace?.steps.length ?? 1) - 1
                }
                onClick={() => {
                  setIsPlaying(false);
                  if (parsedTrace) {
                    setStepIndex(stepOver(parsedTrace, safeStepIndex));
                  }
                }}
              >
                Step over
              </button>
              <button
                type="button"
                className="dbg-btn"
                disabled={
                  !hasTraceSteps ||
                  safeStepIndex >= (parsedTrace?.steps.length ?? 1) - 1
                }
                onClick={() => {
                  setIsPlaying(false);
                  if (parsedTrace) {
                    setStepIndex(stepInto(parsedTrace, safeStepIndex));
                  }
                }}
              >
                Step into
              </button>
              <button
                type="button"
                className="dbg-btn"
                disabled={
                  !hasTraceSteps ||
                  safeStepIndex >= (parsedTrace?.steps.length ?? 1) - 1
                }
                onClick={() => {
                  setIsPlaying(false);
                  if (parsedTrace) {
                    setStepIndex(stepOut(parsedTrace, safeStepIndex));
                  }
                }}
              >
                Step out
              </button>
              <button
                type="button"
                className="dbg-btn"
                disabled={!hasTraceSteps || breakpoints.size === 0}
                title="Breakpoints jump between recorded trace steps (does not pause a live sandbox)"
                onClick={handleContinueBreakpoint}
              >
                Next BP
              </button>
            </div>

            <div className="live-scrubber-row">
              <label htmlFor="live-timeline-range" className="sr-only">
                Trace timeline scrubber
              </label>
              <input
                id="live-timeline-range"
                type="range"
                className="live-scrubber"
                min={0}
                max={Math.max(0, (parsedTrace?.steps.length ?? 1) - 1)}
                value={safeStepIndex}
                disabled={!hasTraceSteps}
                onChange={(e) => {
                  setIsPlaying(false);
                  setStepIndex(Number.parseInt(e.target.value, 10));
                }}
              />
              <span className="mono live-hint">
                {hasTraceSteps
                  ? `${safeStepIndex + 1} / ${parsedTrace?.steps.length} (${currentStep?.event})`
                  : "0 / 0"}
              </span>
            </div>

            <p className="live-replay-note">
              Trace replay steps through recorded events — breakpoints jump
              between recorded lines and do not pause a running sandbox process.
              {bpNotice ? ` ${bpNotice}` : ""}
            </p>
          </div>

          {/* Output / Stdin / Predict Tabs */}
          <div
            className="live-bottom-tabs"
            role="tablist"
            aria-label="Console tabs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === "output"}
              className={
                bottomTab === "output"
                  ? "live-btab live-btab-active"
                  : "live-btab"
              }
              onClick={() => setBottomTab("output")}
            >
              Output
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === "stdin"}
              className={
                bottomTab === "stdin"
                  ? "live-btab live-btab-active"
                  : "live-btab"
              }
              onClick={() => setBottomTab("stdin")}
            >
              Input (stdin)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={bottomTab === "predict"}
              className={
                bottomTab === "predict"
                  ? "live-btab live-btab-active"
                  : "live-btab"
              }
              onClick={() => setBottomTab("predict")}
            >
              Predict vs Actual
              {predictionResult && (
                <span
                  className={
                    predictionResult.matched
                      ? "pred-dot pred-ok"
                      : "pred-dot pred-miss"
                  }
                  aria-label={
                    predictionResult.matched
                      ? "Prediction matched"
                      : "Prediction mismatch"
                  }
                />
              )}
            </button>
          </div>

          <div className="live-bottom-body">
            {bottomTab === "output" && (
              <div className="live-output-stack">
                {parsedTrace?.malformedWarning && (
                  <p className="live-warn-line" role="alert">
                    {parsedTrace.malformedWarning}
                  </p>
                )}
                {parsedTrace?.truncated && (
                  <p className="live-warn-line">
                    Trace truncated ({parsedTrace.truncationReason ?? "limit"}).
                  </p>
                )}
                {jobDetail?.stdout_truncated && (
                  <p className="live-warn-line">
                    Stdout truncated at sandbox output limit.
                  </p>
                )}
                {jobDetail?.stderr_truncated && (
                  <p className="live-warn-line">
                    Stderr truncated at sandbox output limit.
                  </p>
                )}
                {(safeStdout.strippedControls ||
                  safeStderr.strippedControls) && (
                  <p className="live-hint">
                    Control/ANSI/BiDi sequences were stripped from untrusted
                    output.
                  </p>
                )}

                {safeErrorType && (
                  <div className="live-out-block live-out-err" role="alert">
                    <span className="live-subhead">Error</span>
                    <pre className="live-pre">
                      {safeErrorType}
                      {safeErrorMsg ? `: ${safeErrorMsg}` : ""}
                    </pre>
                  </div>
                )}

                <div className="live-out-block">
                  <span className="live-subhead">stdout</span>
                  <pre className="live-pre" data-testid="live-stdout">
                    {safeStdout.text ||
                      (jobStatus === "running" || jobStatus === "queued"
                        ? "Waiting for output…"
                        : "—")}
                  </pre>
                </div>

                {safeStderr.text && (
                  <div className="live-out-block live-out-err">
                    <span className="live-subhead">stderr</span>
                    <pre className="live-pre" data-testid="live-stderr">
                      {safeStderr.text}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {bottomTab === "stdin" && (
              <div className="live-field-stack">
                <label htmlFor="live-stdin" className="live-subhead">
                  Standard input (passed to Python `input()` / `sys.stdin`)
                </label>
                <textarea
                  id="live-stdin"
                  className="live-textarea mono"
                  rows={4}
                  value={stdinText}
                  onChange={(e) => setStdinText(e.target.value)}
                  placeholder="Optional stdin lines…"
                />
              </div>
            )}

            {bottomTab === "predict" && (
              <div className="live-field-stack">
                <label htmlFor="live-prediction" className="live-subhead">
                  Predict stdout before running (never reveals hidden tests)
                </label>
                <textarea
                  id="live-prediction"
                  className="live-textarea mono"
                  rows={3}
                  value={predictionText}
                  onChange={(e) => setPredictionText(e.target.value)}
                  placeholder="Enter expected stdout…"
                />
                {predictionResult ? (
                  <div
                    className={
                      predictionResult.matched
                        ? "feedback-box feedback-correct"
                        : "feedback-box feedback-retry"
                    }
                    role="status"
                    data-testid="prediction-result"
                  >
                    <strong>
                      {predictionResult.matched
                        ? "Prediction matched."
                        : "Prediction mismatch."}
                    </strong>{" "}
                    <span>{predictionResult.explanation}</span>
                    <div className="pred-compare-grid">
                      <div>
                        <span className="live-subhead">Your prediction</span>
                        <pre className="live-pre">
                          {predictionResult.normalizedPredicted || "(empty)"}
                        </pre>
                      </div>
                      <div>
                        <span className="live-subhead">Actual stdout</span>
                        <pre className="live-pre">
                          {predictionResult.normalizedActual || "(empty)"}
                        </pre>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="live-hint">
                    Run or Trace your code to compare your prediction against
                    actual stdout.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

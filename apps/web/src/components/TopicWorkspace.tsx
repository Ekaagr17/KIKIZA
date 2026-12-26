"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  ContentBlockResponse,
  PracticeQuestionPublic,
  TopicDetailResponse,
} from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import { CodingExercisePanel } from "@/components/praxis-live/CodingExercisePanel";
import { PraxisLiveWorkbench } from "@/components/praxis-live/PraxisLiveWorkbench";
import { MathText } from "@/components/MathText";
import { MermaidDiagram } from "@/components/MermaidDiagram";
import { AiTutorPanel } from "@/components/revision/AiTutorPanel";
import { SearchVisualizer } from "@/components/SearchVisualizer";
import { SimpleProse } from "@/components/SimpleProse";
import { StudentWorkspaceTools } from "@/components/StudentWorkspaceTools";
import { DataStructureVisualizer } from "@/components/visualizers/DataStructureVisualizer";
import type { VisualizerKind } from "@/lib/simulations/data-structures";

const TOPIC_VISUALIZER_MAP: Record<string, VisualizerKind[]> = {
  "stacks-and-queues": ["stack", "queue"],
  "demo-sem3-concept-slot": ["bst"],
  "shortest-paths-dijkstra": ["dijkstra"],
};
import {
  ApiError,
  checkDemoPracticeAnswer,
  fetchTopicProgress,
  submitQuestionAttempt,
  updateTopicProgress,
} from "@/lib/api";
import {
  ARCHETYPE_LABELS,
  chooseDefaultTab,
  resolveWorkspaceTabs,
  type WorkspaceTabId,
} from "@/lib/curriculum-archetypes";
import {
  generateBinarySearchTrace,
  worstCaseComparisons,
  type SearchAlgorithm,
} from "@/lib/simulations/searching";

const STORAGE_PREFIX = "praxis-demo-progress:";

interface QuestionFeedback {
  selectedIndex: number;
  isCorrect: boolean;
  explanation: string;
  persisted: boolean;
}

function readLocalCompletion(slug: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(`${STORAGE_PREFIX}${slug}`) === "completed"
    );
  } catch {
    return false;
  }
}

function writeLocalCompletion(slug: string, completed: boolean): void {
  try {
    if (completed) {
      window.localStorage.setItem(`${STORAGE_PREFIX}${slug}`, "completed");
    } else {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${slug}`);
    }
  } catch {
    // Ignore storage quota/privacy-mode errors in demo mode.
  }
}

function parseSimConfig(block: ContentBlockResponse): {
  algorithm: SearchAlgorithm;
  defaultArray: number[];
  defaultTarget: number;
} {
  const payload = block.payload_json;
  const rawAlgo = payload.algorithm;
  const algorithm: SearchAlgorithm =
    rawAlgo === "linear-search" ? "linear-search" : "binary-search";
  const rawArr = Array.isArray(payload.defaultArray)
    ? payload.defaultArray.filter((v): v is number => typeof v === "number")
    : [4, 9, 13, 18, 25, 31, 37, 44, 52, 60];
  const rawTarget =
    typeof payload.defaultTarget === "number" ? payload.defaultTarget : 37;
  return { algorithm, defaultArray: rawArr, defaultTarget: rawTarget };
}

export function TopicWorkspace({
  topic,
  questions,
}: {
  topic: TopicDetailResponse;
  questions: PracticeQuestionPublic[];
}) {
  const { user, csrfToken, isLoading: authLoading } = useAuth();

  const grouped = useMemo(() => {
    const byPillar: Record<string, ContentBlockResponse[]> = {
      learn: [],
      visualize: [],
      experiment: [],
      praxis_live: [],
      assess: [],
      revise: [],
    };
    for (const block of topic.content_blocks) {
      byPillar[block.pillar]?.push(block);
    }
    return byPillar;
  }, [topic.content_blocks]);

  const extraVisualizers = TOPIC_VISUALIZER_MAP[topic.slug] ?? [];
  const [selectedDsViz, setSelectedDsViz] = useState<VisualizerKind>(
    extraVisualizers[0] ?? "stack",
  );

  const availableTabs = useMemo(
    () =>
      resolveWorkspaceTabs({
        archetype: topic.topic_archetype,
        learnCount: grouped.learn?.length ?? 0,
        hasVisualize:
          (grouped.visualize?.length ?? 0) > 0 || extraVisualizers.length > 0,
        hasExperiment: (grouped.experiment?.length ?? 0) > 0,
        hasPraxisLive: (grouped.praxis_live?.length ?? 0) > 0,
        questionCount: questions.length,
        hasAssess: (grouped.assess?.length ?? 0) > 0,
        reviseCount: grouped.revise?.length ?? 0,
      }),
    [topic.topic_archetype, grouped, questions.length, extraVisualizers.length],
  );

  // Binary Search still opens directly on its interactive visualizer centrepiece.
  const initialTab = chooseDefaultTab(topic.slug, availableTabs);
  const [activeTab, setActiveTab] = useState<WorkspaceTabId>(initialTab);

  // Separate states: local demo completion vs. server-persisted account progress.
  const [completedLocal, setCompletedLocal] = useState<boolean>(false);
  const [serverCompleted, setServerCompleted] = useState<boolean>(false);
  const [serverAttemptCount, setServerAttemptCount] = useState<number>(0);
  const [progressBusy, setProgressBusy] = useState<boolean>(false);
  const [progressError, setProgressError] = useState<string | null>(null);

  const [feedbackByQuestion, setFeedbackByQuestion] = useState<
    Record<string, QuestionFeedback>
  >({});
  const [checkingQuestionId, setCheckingQuestionId] = useState<string | null>(
    null,
  );
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [multiSelections, setMultiSelections] = useState<
    Record<string, number[]>
  >({});
  const [numericInputs, setNumericInputs] = useState<Record<string, string>>(
    {},
  );

  const [prediction, setPrediction] = useState<
    "left" | "right" | "found" | null
  >(null);

  // Hydrate strictly local completion when signed out (never synced to account).
  useEffect(() => {
    if (authLoading || user) return;
    const stored = readLocalCompletion(topic.slug);
    const id = window.requestAnimationFrame(() => setCompletedLocal(stored));
    return () => window.cancelAnimationFrame(id);
  }, [authLoading, user, topic.slug]);

  // Hydrate persisted server progress when signed in.
  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    fetchTopicProgress(topic.slug, { signal: controller.signal })
      .then((res) => {
        setServerCompleted(res.status === "completed");
        setServerAttemptCount(res.attempt_count);
        setProgressError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setProgressError(
          err instanceof ApiError
            ? err.message
            : "Could not load saved progress.",
        );
      });
    return () => controller.abort();
  }, [authLoading, user, topic.slug]);

  async function handleToggleComplete() {
    setProgressError(null);
    if (!user || !csrfToken) {
      const next = !completedLocal;
      setCompletedLocal(next);
      writeLocalCompletion(topic.slug, next);
      return;
    }

    const nextStatus = serverCompleted ? "in_progress" : "completed";
    setProgressBusy(true);
    try {
      const updated = await updateTopicProgress(
        topic.slug,
        nextStatus,
        csrfToken,
      );
      setServerCompleted(updated.status === "completed");
      setServerAttemptCount(updated.attempt_count);
    } catch (err) {
      setProgressError(
        err instanceof ApiError ? err.message : "Could not save progress.",
      );
    } finally {
      setProgressBusy(false);
    }
  }

  async function handleAnswerQuestion(
    questionId: string,
    optionIndex: number | null,
    extra?: {
      selectedOptionIndices?: number[];
      submittedNumerical?: number;
    },
  ) {
    setPracticeError(null);
    setCheckingQuestionId(questionId);
    try {
      if (user && csrfToken) {
        const res = await submitQuestionAttempt(
          questionId,
          optionIndex,
          csrfToken,
          extra,
        );
        setFeedbackByQuestion((prev) => ({
          ...prev,
          [questionId]: {
            selectedIndex: optionIndex ?? -1,
            isCorrect: res.is_correct,
            explanation: res.explanation,
            persisted: true,
          },
        }));
        setServerAttemptCount((c) => c + 1);
      } else {
        const res = await checkDemoPracticeAnswer(
          questionId,
          optionIndex,
          extra,
        );
        setFeedbackByQuestion((prev) => ({
          ...prev,
          [questionId]: {
            selectedIndex: optionIndex ?? -1,
            isCorrect: res.is_correct,
            explanation: res.explanation,
            persisted: false,
          },
        }));
      }
    } catch (err) {
      setPracticeError(
        err instanceof ApiError
          ? err.message
          : "Unable to check answer right now.",
      );
    } finally {
      setCheckingQuestionId(null);
    }
  }

  const simBlock = grouped.visualize?.[0];
  const simConfig = simBlock ? parseSimConfig(simBlock) : null;
  const expBlock = grouped.experiment?.[0];
  const subtopics = topic.subtopics ?? [];

  const expData = useMemo(() => {
    if (!expBlock) return null;
    const arr = Array.isArray(expBlock.payload_json.array)
      ? expBlock.payload_json.array.filter(
          (v): v is number => typeof v === "number",
        )
      : [4, 9, 13, 18, 25, 31, 37, 44, 52, 60];
    const target =
      typeof expBlock.payload_json.target === "number"
        ? expBlock.payload_json.target
        : 18;
    const sizes = Array.isArray(expBlock.payload_json.comparisonSizes)
      ? expBlock.payload_json.comparisonSizes.filter(
          (v): v is number => typeof v === "number",
        )
      : [8, 32, 128, 1024, 1_000_000];
    const trace = generateBinarySearchTrace(arr, target);
    const firstNarrow = trace.steps.find((s) => s.decisionDirection !== null);
    return {
      array: arr,
      target,
      sizes,
      firstMid: firstNarrow?.mid ?? 0,
      firstMidValue: arr[firstNarrow?.mid ?? 0] ?? 0,
      actualDirection: firstNarrow?.decisionDirection ?? "absent",
      explanation: firstNarrow?.explanation ?? "",
    };
  }, [expBlock]);

  const isCompleted = user ? serverCompleted : completedLocal;
  const archetypeLabel =
    ARCHETYPE_LABELS[topic.topic_archetype] ?? topic.topic_archetype;

  return (
    <div className="workspace-container">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/learn">Semesters</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/learn/subjects/${topic.subject_slug}`}>
          {topic.subject_title}
        </Link>
        <span aria-hidden="true">/</span>
        <span>Unit {topic.unit_number}</span>
        {topic.parent_topic_slug && (
          <>
            <span aria-hidden="true">/</span>
            <Link href={`/learn/topics/${topic.parent_topic_slug}`}>
              {topic.parent_topic_title ?? topic.parent_topic_slug}
            </Link>
          </>
        )}
      </nav>

      <header className="topic-header">
        <div className="topic-header-main">
          <p className="eyebrow">
            Semester {topic.semester_number} · Unit {topic.unit_number}:{" "}
            {topic.unit_title}
            {topic.parent_topic_slug ? " · Subtopic" : ""}
          </p>
          <h1 className="topic-title">{topic.title}</h1>
          {topic.summary && <p className="topic-summary">{topic.summary}</p>}
          <div className="topic-meta-row">
            <span className="meta-pill meta-pill-subtle">{archetypeLabel}</span>
            <span className="meta-pill">{topic.difficulty}</span>
            {topic.estimated_minutes !== null && (
              <span className="meta-pill mono">
                {topic.estimated_minutes} min
              </span>
            )}
            {topic.is_demo && (
              <span className="meta-pill meta-pill-demo">Synthetic Demo</span>
            )}
          </div>
          {topic.prerequisites.length > 0 && (
            <p className="prereq-line">
              Prerequisite:{" "}
              {topic.prerequisites.map((pre, idx) => (
                <span key={pre.topic_id}>
                  {idx > 0 && ", "}
                  <Link
                    href={`/learn/topics/${pre.slug}`}
                    className="inline-link"
                  >
                    {pre.title}
                  </Link>{" "}
                  <span className="muted-inline">({pre.relation_type})</span>
                </span>
              ))}
            </p>
          )}
          {topic.parent_topic_slug && (
            <p className="prereq-line">
              Part of:{" "}
              <Link
                href={`/learn/topics/${topic.parent_topic_slug}`}
                className="inline-link"
              >
                ← {topic.parent_topic_title ?? topic.parent_topic_slug}
              </Link>
            </p>
          )}
        </div>

        <div className="topic-progress-box">
          <button
            type="button"
            className={
              isCompleted ? "action-button action-completed" : "action-button"
            }
            aria-pressed={isCompleted}
            disabled={progressBusy || authLoading}
            onClick={handleToggleComplete}
          >
            {user
              ? serverCompleted
                ? "Completed (saved)"
                : "Mark complete"
              : completedLocal
                ? "Marked complete locally"
                : "Mark complete (local)"}
          </button>
          <p className="local-note">
            {user ? (
              <>
                Saved to your account · {serverAttemptCount} attempt
                {serverAttemptCount === 1 ? "" : "s"} recorded.
              </>
            ) : (
              <>
                Saved in this browser only.{" "}
                <Link href="/login" className="inline-link">
                  Sign in
                </Link>{" "}
                to save progress to your account.
              </>
            )}
          </p>
          {progressError && (
            <p className="local-error" role="alert">
              {progressError}
            </p>
          )}
        </div>
      </header>

      <StudentWorkspaceTools topicSlug={topic.slug} />

      {subtopics.length > 0 && (
        <nav
          className="subtopic-nav-panel"
          aria-label="Subtopics in this topic"
        >
          <span className="viz-metric-label">Subtopics</span>
          <ul className="prereq-chip-list">
            {subtopics.map((sub) => (
              <li key={sub.id}>
                <Link
                  href={`/learn/topics/${sub.slug}`}
                  className="prereq-link-chip"
                >
                  {sub.title} →
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div
        className="tab-bar"
        role="tablist"
        aria-label="Topic learning modules"
      >
        {availableTabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              className={isSelected ? "tab-button tab-active" : "tab-button"}
              onClick={() => setActiveTab(tab.id)}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span className="tab-count">{tab.count}</span>
              )}
              {tab.planned && <span className="tab-planned">Soon</span>}
            </button>
          );
        })}
      </div>

      {activeTab === "learn" && (
        <div
          role="tabpanel"
          id="panel-learn"
          aria-labelledby="tab-learn"
          className="lesson-panel"
        >
          {grouped.learn && grouped.learn.length > 0 ? (
            <div className="lesson-article">
              {grouped.learn.map((block) => (
                <article key={block.id} id={block.id} className="lesson-block">
                  <p className="eyebrow">
                    {block.content_kind.replace("_", " ")}
                  </p>
                  <h2 className="lesson-heading">{block.title}</h2>
                  {block.body_markdown && (
                    <SimpleProse markdown={block.body_markdown} />
                  )}
                </article>
              ))}
              {simConfig && (
                <div className="lesson-cta">
                  <button
                    type="button"
                    className="action-button action-primary"
                    onClick={() => setActiveTab("visualize")}
                  >
                    Open Interactive Visualizer →
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="muted-note">
              No learning blocks published for this topic yet.
            </p>
          )}
        </div>
      )}

      {activeTab === "visualize" && (
        <div
          role="tabpanel"
          id="panel-visualize"
          aria-labelledby="tab-visualize"
          className="lesson-panel"
        >
          {simBlock && simConfig ? (
            <div>
              <div className="viz-intro">
                <h2 className="lesson-heading">{simBlock.title}</h2>
                {simBlock.body_markdown && (
                  <p className="viz-sub">{simBlock.body_markdown}</p>
                )}
              </div>
              <SearchVisualizer
                algorithm={simConfig.algorithm}
                defaultArray={simConfig.defaultArray}
                defaultTarget={simConfig.defaultTarget}
              />
            </div>
          ) : extraVisualizers.length > 0 ? (
            <div>
              {extraVisualizers.length > 1 && (
                <div
                  className="predict-options"
                  role="group"
                  aria-label="Choose interactive visualizer"
                  style={{ marginBottom: "1rem" }}
                >
                  {extraVisualizers.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={
                        selectedDsViz === kind
                          ? "action-button action-selected"
                          : "action-button"
                      }
                      onClick={() => setSelectedDsViz(kind)}
                    >
                      {kind === "stack"
                        ? "Stack (LIFO)"
                        : kind === "queue"
                          ? "Queue (FIFO)"
                          : kind.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
              <DataStructureVisualizer kind={selectedDsViz} />
            </div>
          ) : (
            (() => {
              const diagramBlocks = (grouped.visualize ?? []).filter(
                (b) =>
                  b.content_kind === "diagram_spec" &&
                  typeof b.payload_json?.code === "string",
              );
              if (diagramBlocks.length > 0) {
                return (
                  <div style={{ display: "grid", gap: "1rem" }}>
                    {diagramBlocks.map((b) => (
                      <MermaidDiagram
                        key={b.id}
                        title={b.title}
                        code={String(b.payload_json.code)}
                      />
                    ))}
                  </div>
                );
              }
              return (
                <p className="muted-note">
                  No visualization configured for this topic yet.
                </p>
              );
            })()
          )}
          {simBlock &&
            (grouped.visualize ?? [])
              .filter(
                (b) =>
                  b.content_kind === "diagram_spec" &&
                  typeof b.payload_json?.code === "string",
              )
              .map((b) => (
                <MermaidDiagram
                  key={b.id}
                  title={b.title}
                  code={String(b.payload_json.code)}
                />
              ))}
        </div>
      )}

      {activeTab === "experiment" && expData && (
        <div
          role="tabpanel"
          id="panel-experiment"
          aria-labelledby="tab-experiment"
          className="lesson-panel"
        >
          <div className="experiment-layout">
            <article className="lesson-block">
              <p className="eyebrow">Predict Before Stepping</p>
              <h2 className="lesson-heading">{expBlock?.title}</h2>
              {expBlock?.body_markdown && (
                <SimpleProse markdown={expBlock.body_markdown} />
              )}

              <div className="predict-card">
                <p className="predict-prompt">
                  Sorted array:{" "}
                  <code className="inline-code">
                    [{expData.array.join(", ")}]
                  </code>
                  <br />
                  Target: <code className="inline-code">
                    {expData.target}
                  </code>{" "}
                  · First midpoint:{" "}
                  <code className="inline-code">
                    arr[{expData.firstMid}] = {expData.firstMidValue}
                  </code>
                </p>
                <p className="predict-question">
                  Which direction does the search move next?
                </p>
                <div
                  className="predict-options"
                  role="group"
                  aria-label="Prediction choices"
                >
                  <button
                    type="button"
                    className={
                      prediction === "left"
                        ? "action-button action-selected"
                        : "action-button"
                    }
                    onClick={() => setPrediction("left")}
                  >
                    Search left half
                  </button>
                  <button
                    type="button"
                    className={
                      prediction === "found"
                        ? "action-button action-selected"
                        : "action-button"
                    }
                    onClick={() => setPrediction("found")}
                  >
                    Found immediately
                  </button>
                  <button
                    type="button"
                    className={
                      prediction === "right"
                        ? "action-button action-selected"
                        : "action-button"
                    }
                    onClick={() => setPrediction("right")}
                  >
                    Search right half
                  </button>
                </div>
                {prediction !== null && (
                  <div
                    className={
                      prediction === expData.actualDirection
                        ? "feedback-box feedback-correct"
                        : "feedback-box feedback-retry"
                    }
                    role="status"
                  >
                    <strong>
                      {prediction === expData.actualDirection
                        ? "Prediction matched."
                        : `Actual next move: ${expData.actualDirection}.`}
                    </strong>{" "}
                    <span>{expData.explanation}</span>
                  </div>
                )}
              </div>
            </article>

            <article className="lesson-block">
              <p className="eyebrow">Growth Comparison</p>
              <h2 className="lesson-heading">
                Worst-Case Comparisons: Linear vs. Binary
              </h2>
              <table className="comparison-table">
                <thead>
                  <tr>
                    <th scope="col">Array size (n)</th>
                    <th scope="col">Linear Search</th>
                    <th scope="col">Binary Search</th>
                  </tr>
                </thead>
                <tbody>
                  {expData.sizes.map((n) => {
                    const cmp = worstCaseComparisons(n);
                    return (
                      <tr key={n}>
                        <td className="mono">{n.toLocaleString("en-US")}</td>
                        <td className="mono">
                          {cmp.linear.toLocaleString("en-US")}
                        </td>
                        <td className="mono viz-accent-mid">{cmp.binary}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </article>
          </div>
        </div>
      )}

      {activeTab === "praxis_live" && (
        <div
          role="tabpanel"
          id="panel-praxis_live"
          aria-labelledby="tab-praxis_live"
          className="lesson-panel"
        >
          <PraxisLiveWorkbench topic={topic} />
          <div style={{ marginTop: "2rem" }}>
            <CodingExercisePanel topicSlug={topic.slug} />
          </div>
        </div>
      )}

      {activeTab === "practice" && (
        <div
          role="tabpanel"
          id="panel-practice"
          aria-labelledby="tab-practice"
          className="lesson-panel"
        >
          <p className="practice-disclaimer">
            {user ? (
              <>
                Answers are graded server-side and recorded in your immutable
                practice history. Explanations appear only after submission.
              </>
            ) : (
              <>
                Demo mode: answers are graded server-side for instant feedback
                without saving.{" "}
                <Link href="/login" className="inline-link">
                  Sign in
                </Link>{" "}
                to save your attempt history.
              </>
            )}
          </p>
          {practiceError && (
            <div className="viz-error" role="alert">
              <span>{practiceError}</span>
            </div>
          )}
          <div className="practice-list">
            {questions.map((question, qIdx) => {
              const feedback = feedbackByQuestion[question.id];
              const isBusy = checkingQuestionId === question.id;
              const isMulti =
                question.question_type === "multi_select" ||
                question.expects_multi_select;
              const isNumericInput = Boolean(question.has_numerical_input);
              const selectedSet = multiSelections[question.id] ?? [];
              const numVal = numericInputs[question.id] ?? "";
              return (
                <article key={question.id} className="practice-item">
                  <p className="eyebrow">
                    Question {qIdx + 1} ·{" "}
                    {question.question_type.replace(/_/g, " ")} ·{" "}
                    {question.marks ?? 1}{" "}
                    {(question.marks ?? 1) === 1 ? "mark" : "marks"}
                  </p>
                  <h2 className="practice-prompt">
                    <MathText text={question.prompt} />
                  </h2>
                  {isMulti ? (
                    <div
                      className="practice-options"
                      role="group"
                      aria-label={`${question.prompt} (select all that apply)`}
                    >
                      {question.options.map((opt, oIdx) => {
                        const checked = selectedSet.includes(oIdx);
                        return (
                          <label
                            key={opt}
                            className={
                              checked
                                ? "option-button option-chosen"
                                : "option-button"
                            }
                            style={{ cursor: "pointer" }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isBusy}
                              onChange={() =>
                                setMultiSelections((prev) => {
                                  const cur = prev[question.id] ?? [];
                                  const next = cur.includes(oIdx)
                                    ? cur.filter((x) => x !== oIdx)
                                    : [...cur, oIdx];
                                  return { ...prev, [question.id]: next };
                                })
                              }
                            />
                            <span className="mono option-key">
                              {String.fromCharCode(65 + oIdx)}
                            </span>
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={isBusy || selectedSet.length === 0}
                        onClick={() =>
                          handleAnswerQuestion(question.id, null, {
                            selectedOptionIndices: selectedSet,
                          })
                        }
                      >
                        Submit selected ({selectedSet.length})
                      </button>
                    </div>
                  ) : isNumericInput ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsed = Number(numVal.trim());
                        if (!numVal.trim() || !Number.isFinite(parsed)) {
                          setPracticeError(
                            "Enter a valid finite decimal or negative number.",
                          );
                          return;
                        }
                        void handleAnswerQuestion(question.id, null, {
                          submittedNumerical: parsed,
                        });
                      }}
                      style={{
                        display: "flex",
                        gap: "0.6rem",
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      <input
                        type="number"
                        step="any"
                        aria-label={`Numerical answer for question ${qIdx + 1}`}
                        className="workspace-tools-select"
                        placeholder="e.g. -2.5 or 42"
                        value={numVal}
                        onChange={(e) =>
                          setNumericInputs((prev) => ({
                            ...prev,
                            [question.id]: e.target.value,
                          }))
                        }
                      />
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={isBusy || !numVal.trim()}
                      >
                        Check answer
                      </button>
                    </form>
                  ) : (
                    <div
                      className="practice-options"
                      role="group"
                      aria-label={question.prompt}
                    >
                      {question.options.map((opt, oIdx) => {
                        const chosen = feedback?.selectedIndex === oIdx;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={isBusy}
                            className={
                              chosen
                                ? "option-button option-chosen"
                                : "option-button"
                            }
                            aria-pressed={chosen}
                            onClick={() =>
                              handleAnswerQuestion(question.id, oIdx)
                            }
                          >
                            <span className="mono option-key">
                              {String.fromCharCode(65 + oIdx)}
                            </span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {feedback && (
                    <div
                      className={
                        feedback.isCorrect
                          ? "feedback-box feedback-correct"
                          : "feedback-box feedback-retry"
                      }
                      role="status"
                    >
                      <strong>
                        {feedback.isCorrect ? "Correct." : "Not quite."}
                      </strong>{" "}
                      <span>
                        <MathText text={feedback.explanation} />
                      </span>
                      {feedback.persisted && (
                        <span className="attempt-saved-note">
                          {" "}
                          (Saved to history)
                        </span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === "assess" && (
        <div
          role="tabpanel"
          id="panel-assess"
          aria-labelledby="tab-assess"
          className="lesson-panel"
        >
          <div className="lesson-article">
            {(grouped.assess ?? []).map((block) => (
              <article key={block.id} id={block.id} className="lesson-block">
                <p className="eyebrow">
                  {block.content_kind.replace("_", " ")}
                </p>
                <h2 className="lesson-heading">{block.title}</h2>
                {block.body_markdown && (
                  <SimpleProse markdown={block.body_markdown} />
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {activeTab === "revise" && (
        <div
          role="tabpanel"
          id="panel-revise"
          aria-labelledby="tab-revise"
          className="lesson-panel"
        >
          <div className="lesson-article">
            {(grouped.revise ?? []).map((block) => (
              <article key={block.id} id={block.id} className="lesson-block">
                <p className="eyebrow">
                  {block.content_kind.replace("_", " ")}
                </p>
                <h2 className="lesson-heading">{block.title}</h2>
                {block.body_markdown && (
                  <SimpleProse markdown={block.body_markdown} />
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      <section style={{ marginTop: "2.5rem" }} aria-label="Contextual AI tutor">
        <AiTutorPanel topicSlug={topic.slug} topicTitle={topic.title} />
      </section>

      <footer className="topic-footer">
        <div className="topic-nav-links">
          {topic.prev_topic_slug ? (
            <Link
              href={`/learn/topics/${topic.prev_topic_slug}`}
              className="action-button"
            >
              ← Previous topic
            </Link>
          ) : (
            <span />
          )}
          {topic.next_topic_slug && (
            <Link
              href={`/learn/topics/${topic.next_topic_slug}`}
              className="action-button action-primary"
            >
              Next topic →
            </Link>
          )}
        </div>

        {topic.provenance.length > 0 && (
          <p className="provenance-line">
            Source: {topic.provenance[0]?.source_title} (
            {topic.provenance[0]?.license_classification},{" "}
            {topic.provenance[0]?.verification_status})
          </p>
        )}
      </footer>
    </div>
  );
}

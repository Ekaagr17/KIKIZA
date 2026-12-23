"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  ContentBlockResponse,
  TopicDetailResponse,
} from "@praxis/contracts";
import { SearchVisualizer } from "@/components/SearchVisualizer";
import { SimpleProse } from "@/components/SimpleProse";
import {
  generateBinarySearchTrace,
  worstCaseComparisons,
  type SearchAlgorithm,
} from "@/lib/simulations/searching";

type TabId = "learn" | "visualize" | "experiment" | "practice";

const STORAGE_PREFIX = "praxis-demo-progress:";

interface McqPayload {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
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

function parseMcq(block: ContentBlockResponse): McqPayload | null {
  const p = block.payload_json;
  if (
    typeof p.id !== "string" ||
    typeof p.prompt !== "string" ||
    !Array.isArray(p.options) ||
    typeof p.correctIndex !== "number" ||
    typeof p.explanation !== "string"
  ) {
    return null;
  }
  const options = p.options.filter(
    (item): item is string => typeof item === "string",
  );
  if (options.length === 0) return null;
  return {
    id: p.id,
    prompt: p.prompt,
    options,
    correctIndex: p.correctIndex,
    explanation: p.explanation,
  };
}

export function TopicWorkspace({ topic }: { topic: TopicDetailResponse }) {
  const grouped = useMemo(() => {
    const byPillar: Record<string, ContentBlockResponse[]> = {
      learn: [],
      visualize: [],
      experiment: [],
      practice: [],
    };
    for (const block of topic.content_blocks) {
      byPillar[block.pillar]?.push(block);
    }
    return byPillar;
  }, [topic.content_blocks]);

  const availableTabs: { id: TabId; label: string; count?: number }[] = [
    { id: "learn", label: "Learn", count: grouped.learn?.length },
    { id: "visualize", label: "Visualize" },
    ...(grouped.experiment && grouped.experiment.length > 0
      ? [{ id: "experiment" as const, label: "Experiment" }]
      : []),
    { id: "practice", label: "Practice", count: grouped.practice?.length },
  ];

  // Open Binary Search directly on Visualize so the interactive explorer is front and centre.
  const initialTab: TabId =
    topic.slug === "binary-search" ? "visualize" : "learn";
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [completedLocal, setCompletedLocal] = useState<boolean>(false);

  // Experiment predict-next-step state
  const [prediction, setPrediction] = useState<
    "left" | "right" | "found" | null
  >(null);

  useEffect(() => {
    // Hydrate browser-local demo state after mount to avoid SSR mismatch.
    const stored = readLocalCompletion(topic.slug);
    const id = window.requestAnimationFrame(() => setCompletedLocal(stored));
    return () => window.cancelAnimationFrame(id);
  }, [topic.slug]);

  function handleToggleComplete() {
    const next = !completedLocal;
    setCompletedLocal(next);
    writeLocalCompletion(topic.slug, next);
  }

  const simBlock = grouped.visualize?.[0];
  const simConfig = simBlock ? parseSimConfig(simBlock) : null;
  const expBlock = grouped.experiment?.[0];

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
      </nav>

      <header className="topic-header">
        <div className="topic-header-main">
          <p className="eyebrow">
            Semester {topic.semester_number} · Unit {topic.unit_number}:{" "}
            {topic.unit_title}
          </p>
          <h1 className="topic-title">{topic.title}</h1>
          {topic.summary && <p className="topic-summary">{topic.summary}</p>}
          <div className="topic-meta-row">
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
        </div>

        <div className="topic-progress-box">
          <button
            type="button"
            className={
              completedLocal
                ? "action-button action-completed"
                : "action-button"
            }
            aria-pressed={completedLocal}
            onClick={handleToggleComplete}
          >
            {completedLocal
              ? "Marked complete locally"
              : "Mark complete (local)"}
          </button>
          <p className="local-note">
            Saved in this browser only. No account or cloud sync yet.
          </p>
        </div>
      </header>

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
                <article key={block.id} className="lesson-block">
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
          ) : (
            <p className="muted-note">
              No visualization configured for this topic yet.
            </p>
          )}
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

      {activeTab === "practice" && (
        <div
          role="tabpanel"
          id="panel-practice"
          aria-labelledby="tab-practice"
          className="lesson-panel"
        >
          <p className="practice-disclaimer">
            Formative local demo checks — instant feedback only. Server-graded
            assessments and saved attempt history arrive in Milestone 2B.
          </p>
          <div className="practice-list">
            {(grouped.practice ?? []).map((block, qIdx) => {
              const mcq = parseMcq(block);
              if (!mcq) return null;
              const selected = answers[mcq.id];
              const isCorrect = selected === mcq.correctIndex;
              return (
                <article key={block.id} className="practice-item">
                  <p className="eyebrow">Question {qIdx + 1}</p>
                  <h2 className="practice-prompt">{mcq.prompt}</h2>
                  <div
                    className="practice-options"
                    role="group"
                    aria-label={mcq.prompt}
                  >
                    {mcq.options.map((opt, oIdx) => {
                      const chosen = selected === oIdx;
                      return (
                        <button
                          key={opt}
                          type="button"
                          className={
                            chosen
                              ? "option-button option-chosen"
                              : "option-button"
                          }
                          aria-pressed={chosen}
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [mcq.id]: oIdx }))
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
                  {selected !== undefined && (
                    <div
                      className={
                        isCorrect
                          ? "feedback-box feedback-correct"
                          : "feedback-box feedback-retry"
                      }
                      role="status"
                    >
                      <strong>{isCorrect ? "Correct." : "Not quite."}</strong>{" "}
                      <span>{mcq.explanation}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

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

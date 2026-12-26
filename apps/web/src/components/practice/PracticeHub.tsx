"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  AttemptHistoryItem,
  MistakeItem,
  PracticeCatalogItem,
} from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import { MathText } from "@/components/MathText";
import {
  ApiError,
  checkDemoPracticeAnswer,
  fetchMyAttempts,
  submitQuestionAttempt,
} from "@/lib/api";
import { fetchMyMistakes, fetchPracticeCatalog } from "@/lib/cycle2-api";
import styles from "./practice.module.css";

type HubTab = "bank" | "mistakes" | "history";
type DifficultyFilter =
  "all" | "introductory" | "foundational" | "intermediate" | "advanced";

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  value: DifficultyFilter;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "introductory", label: "introductory" },
  { value: "foundational", label: "foundational" },
  { value: "intermediate", label: "intermediate" },
  { value: "advanced", label: "advanced" },
];

interface FeedbackState {
  selectedIndex: number;
  isCorrect: boolean;
  explanation: string;
  persisted: boolean;
}

interface ResolvedMistake {
  userId: string;
  questionId: string;
  topicSlug: string;
  topicTitle: string;
  prompt: string;
  explanation: string;
}

function difficultyClass(difficulty: string): string {
  switch (difficulty) {
    case "introductory":
      return `${styles.diffPill} ${styles.diffIntro}`;
    case "foundational":
      return `${styles.diffPill} ${styles.diffFound}`;
    case "intermediate":
      return `${styles.diffPill} ${styles.diffInter}`;
    case "advanced":
      return `${styles.diffPill} ${styles.diffAdv}`;
    default:
      return styles.diffPill ?? "";
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function PracticeHub() {
  const { user, csrfToken, isLoading: authLoading } = useAuth();
  const isSignedIn = !authLoading && user !== null && csrfToken !== null;

  const [activeTab, setActiveTab] = useState<HubTab>("bank");

  // --- Question Bank State ---
  const [difficulty, setDifficulty] = useState<DifficultyFilter>("all");
  const [topicQuery, setTopicQuery] = useState<string>("");
  const [exactTopicSlug, setExactTopicSlug] = useState<string | null>(null);
  const [catalogTick, setCatalogTick] = useState<number>(0);
  const catalogRequestKey = `${difficulty}|${exactTopicSlug ?? ""}|${catalogTick}`;
  const [catalogResult, setCatalogResult] = useState<{
    key: string;
    items: PracticeCatalogItem[];
    total: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, error: null });

  const catalogLoading = catalogResult.key !== catalogRequestKey;
  const catalogItems = catalogResult.items;
  const catalogTotal = catalogResult.total;
  const catalogError = catalogLoading ? null : catalogResult.error;

  const [feedbackByQuestion, setFeedbackByQuestion] = useState<
    Record<string, FeedbackState>
  >({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [multiSelections, setMultiSelections] = useState<
    Record<string, number[]>
  >({});
  const [numericInputs, setNumericInputs] = useState<Record<string, string>>(
    {},
  );

  // --- Mistake Bank State ---
  const [mistakesTick, setMistakesTick] = useState<number>(0);
  const mistakesRequestKey = user ? `${user.id}|${mistakesTick}` : "";
  const [mistakesResult, setMistakesResult] = useState<{
    key: string;
    items: MistakeItem[];
    error: string | null;
  }>({ key: "", items: [], error: null });
  const mistakesLoaded =
    Boolean(user) &&
    mistakesResult.key === mistakesRequestKey &&
    mistakesResult.error === null;
  const mistakesLoading =
    Boolean(user) && mistakesResult.key !== mistakesRequestKey;
  const mistakes = user ? mistakesResult.items : [];
  const mistakesError = user && !mistakesLoading ? mistakesResult.error : null;

  const [selectedMistakeOption, setSelectedMistakeOption] = useState<
    Record<string, number>
  >({});
  const [mistakeFeedback, setMistakeFeedback] = useState<
    Record<string, FeedbackState>
  >({});
  const [resolvedMistakes, setResolvedMistakes] = useState<ResolvedMistake[]>(
    [],
  );
  const visibleResolvedMistakes = user
    ? resolvedMistakes.filter((r) => r.userId === user.id)
    : [];
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);

  // --- Attempt History State ---
  const [attemptsTick, setAttemptsTick] = useState<number>(0);
  const attemptsRequestKey =
    user && activeTab === "history" ? `${user.id}|${attemptsTick}` : "";
  const [attemptsResult, setAttemptsResult] = useState<{
    key: string;
    items: AttemptHistoryItem[];
    total: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, error: null });
  const attemptsLoading =
    Boolean(user) &&
    activeTab === "history" &&
    attemptsResult.key !== attemptsRequestKey;
  const attempts = user ? attemptsResult.items : [];
  const attemptsTotal = user ? attemptsResult.total : 0;
  const attemptsError = user && !attemptsLoading ? attemptsResult.error : null;

  // Load Question Bank catalog from backend.
  useEffect(() => {
    const controller = new AbortController();
    const requestKey = catalogRequestKey;

    fetchPracticeCatalog(
      {
        difficulty: difficulty === "all" ? undefined : difficulty,
        topicSlug: exactTopicSlug ?? undefined,
        limit: 50,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setCatalogResult({
          key: requestKey,
          items: res.items,
          total: res.total,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCatalogResult({
          key: requestKey,
          items: [],
          total: 0,
          error:
            err instanceof ApiError
              ? err.message
              : "Unable to load practice questions from API.",
        });
      });

    return () => controller.abort();
  }, [difficulty, exactTopicSlug, catalogRequestKey]);

  // Load Mistake Bank for signed-in users (also provides badge count).
  useEffect(() => {
    if (authLoading || !user) return;

    const controller = new AbortController();
    const requestKey = mistakesRequestKey;

    fetchMyMistakes(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setMistakesResult({
          key: requestKey,
          items: res.items,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setMistakesResult({
          key: requestKey,
          items: [],
          error:
            err instanceof ApiError
              ? err.message
              : "Unable to load your Mistake Bank.",
        });
      });

    return () => controller.abort();
  }, [authLoading, user, mistakesRequestKey]);

  // Load Attempt History when signed in and tab is active (or refreshed).
  useEffect(() => {
    if (authLoading || !user || activeTab !== "history") return;

    const controller = new AbortController();
    const requestKey = attemptsRequestKey;

    fetchMyAttempts({ limit: 40, signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setAttemptsResult({
          key: requestKey,
          items: res.items,
          total: res.total,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setAttemptsResult({
          key: requestKey,
          items: [],
          total: 0,
          error:
            err instanceof ApiError
              ? err.message
              : "Unable to load your attempt history.",
        });
      });

    return () => controller.abort();
  }, [authLoading, user, activeTab, attemptsRequestKey]);

  const filteredCatalog = useMemo(() => {
    const trimmed = topicQuery.trim().toLowerCase();
    if (!trimmed) return catalogItems;
    return catalogItems.filter(
      (item) =>
        item.topic_slug.toLowerCase().includes(trimmed) ||
        item.topic_title.toLowerCase().includes(trimmed) ||
        item.subject_title.toLowerCase().includes(trimmed) ||
        item.subject_slug.toLowerCase().includes(trimmed) ||
        item.prompt.toLowerCase().includes(trimmed),
    );
  }, [catalogItems, topicQuery]);

  function handleClearFilters() {
    setDifficulty("all");
    setTopicQuery("");
    setExactTopicSlug(null);
  }

  async function handleAnswerCatalogQuestion(
    question: PracticeCatalogItem,
    optionIndex: number | null,
    extra?: {
      selectedOptionIndices?: number[];
      submittedNumerical?: number;
    },
  ) {
    setSubmitError(null);
    setSubmittingId(question.id);
    try {
      if (isSignedIn && csrfToken) {
        const res = await submitQuestionAttempt(
          question.id,
          optionIndex,
          csrfToken,
          extra,
        );
        setFeedbackByQuestion((prev) => ({
          ...prev,
          [question.id]: {
            selectedIndex: optionIndex ?? -1,
            isCorrect: res.is_correct,
            explanation: res.explanation,
            persisted: true,
          },
        }));
        setMistakesTick((t) => t + 1);
        setAttemptsTick((t) => t + 1);
      } else {
        const res = await checkDemoPracticeAnswer(
          question.id,
          optionIndex,
          extra,
        );
        setFeedbackByQuestion((prev) => ({
          ...prev,
          [question.id]: {
            selectedIndex: optionIndex ?? -1,
            isCorrect: res.is_correct,
            explanation: res.explanation,
            persisted: false,
          },
        }));
      }
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : "Unable to grade your answer right now.",
      );
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleRetryMistake(item: MistakeItem) {
    if (!isSignedIn || !user || !csrfToken) return;
    const chosen = selectedMistakeOption[item.question_id];
    if (chosen === undefined) return;

    setRetryError(null);
    setRetryingId(item.question_id);
    try {
      const res = await submitQuestionAttempt(
        item.question_id,
        chosen,
        csrfToken,
      );
      if (res.is_correct) {
        setResolvedMistakes((prev) => [
          {
            userId: user.id,
            questionId: item.question_id,
            topicSlug: item.topic_slug,
            topicTitle: item.topic_title,
            prompt: item.prompt,
            explanation: res.explanation,
          },
          ...prev.filter(
            (r) => !(r.userId === user.id && r.questionId === item.question_id),
          ),
        ]);
        setMistakeFeedback((prev) => {
          const next = { ...prev };
          delete next[item.question_id];
          return next;
        });
        setSelectedMistakeOption((prev) => {
          const next = { ...prev };
          delete next[item.question_id];
          return next;
        });
      } else {
        setMistakeFeedback((prev) => ({
          ...prev,
          [item.question_id]: {
            selectedIndex: chosen,
            isCorrect: false,
            explanation: res.explanation,
            persisted: true,
          },
        }));
      }
      setMistakesTick((t) => t + 1);
      setAttemptsTick((t) => t + 1);
    } catch (err) {
      setRetryError(
        err instanceof ApiError
          ? err.message
          : "Unable to submit retry right now.",
      );
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className={styles.hub}>
      {/* Mode strip */}
      <div
        className={
          !authLoading && !user
            ? `${styles.modeBanner} ${styles.modeBannerDemo}`
            : styles.modeBanner
        }
        role="note"
      >
        <div className={styles.modeBannerLeft}>
          <span
            className={
              !authLoading && user
                ? `${styles.modeTag} ${styles.modeTagSignedIn}`
                : styles.modeTag
            }
          >
            {authLoading
              ? "Checking session"
              : user
                ? "Account Sync"
                : "Demo Mode"}
          </span>
          <span>
            {authLoading
              ? "Loading session status..."
              : user
                ? "Attempts are graded server-side, saved to your Mistake Bank & history, and award XP."
                : "Demo mode — sign in to save attempts & earn XP."}
          </span>
        </div>
        {!authLoading && !user && (
          <div className={styles.modeActions}>
            <Link href="/login" className="inline-link">
              Sign in
            </Link>
            <Link href="/register" className="action-button">
              Create account
            </Link>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div
        className={styles.tabBar}
        role="tablist"
        aria-label="Practice sections"
      >
        <button
          id="tab-bank"
          type="button"
          role="tab"
          aria-selected={activeTab === "bank"}
          aria-controls="panel-bank"
          className={
            activeTab === "bank"
              ? `${styles.tabButton} ${styles.tabActive}`
              : styles.tabButton
          }
          onClick={() => setActiveTab("bank")}
        >
          Question Bank
          {!catalogLoading && !catalogError && (
            <span className={styles.tabBadge}>{catalogTotal}</span>
          )}
        </button>

        <button
          id="tab-mistakes"
          type="button"
          role="tab"
          aria-selected={activeTab === "mistakes"}
          aria-controls="panel-mistakes"
          className={
            activeTab === "mistakes"
              ? `${styles.tabButton} ${styles.tabActive}`
              : styles.tabButton
          }
          onClick={() => setActiveTab("mistakes")}
        >
          Mistake Bank
          {user && mistakesLoaded && (
            <span
              className={
                mistakes.length > 0
                  ? `${styles.tabBadge} ${styles.tabBadgeWarn}`
                  : styles.tabBadge
              }
            >
              {mistakes.length}
            </span>
          )}
        </button>

        <button
          id="tab-history"
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          aria-controls="panel-history"
          className={
            activeTab === "history"
              ? `${styles.tabButton} ${styles.tabActive}`
              : styles.tabButton
          }
          onClick={() => setActiveTab("history")}
        >
          Attempt History
        </button>
      </div>

      {/* TAB 1: QUESTION BANK */}
      {activeTab === "bank" && (
        <section
          id="panel-bank"
          role="tabpanel"
          aria-labelledby="tab-bank"
          className={styles.panel}
        >
          <div className={styles.filterBar}>
            <div className={styles.filterRow}>
              <div
                className={styles.chipGroup}
                role="group"
                aria-label="Filter by difficulty"
              >
                <span className={styles.chipLabel}>Difficulty</span>
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={difficulty === opt.value}
                    className={
                      difficulty === opt.value
                        ? `${styles.chip} ${styles.chipActive}`
                        : styles.chip
                    }
                    onClick={() => setDifficulty(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className={styles.resultSummary}>
                {catalogLoading
                  ? "Loading..."
                  : catalogTotal > catalogItems.length
                    ? `${filteredCatalog.length} shown (${catalogTotal} total)`
                    : `${filteredCatalog.length} shown`}
                {exactTopicSlug ? ` · slug: ${exactTopicSlug}` : ""}
              </span>
            </div>

            <div className={styles.searchRow}>
              <label htmlFor="practice-topic-filter" className="sr-only">
                Filter questions by topic or keyword
              </label>
              <input
                id="practice-topic-filter"
                type="search"
                className={styles.searchInput}
                placeholder="Filter by topic slug, title, subject, or keyword (e.g. binary-search, hashing, tcp)..."
                value={topicQuery}
                onChange={(e) => {
                  setTopicQuery(e.target.value);
                  if (exactTopicSlug) setExactTopicSlug(null);
                }}
              />
              {(difficulty !== "all" ||
                topicQuery.trim().length > 0 ||
                exactTopicSlug !== null) && (
                <button
                  type="button"
                  className="action-button"
                  onClick={handleClearFilters}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {submitError && (
            <div className={styles.errorBox} role="alert">
              <span>{submitError}</span>
              <button
                type="button"
                className="action-button"
                onClick={() => setSubmitError(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {catalogLoading && (
            <div className={styles.skeletonList} aria-busy="true">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className={styles.skeletonCard}>
                  <div
                    className={styles.skeletonBar}
                    style={{ width: "34%" }}
                  />
                  <div
                    className={styles.skeletonBar}
                    style={{ width: "86%" }}
                  />
                  <div
                    className={styles.skeletonBar}
                    style={{ width: "62%" }}
                  />
                </div>
              ))}
            </div>
          )}

          {!catalogLoading && catalogError && (
            <div className={styles.errorBox} role="alert">
              <span>{catalogError}</span>
              <button
                type="button"
                className="action-button"
                onClick={() => setCatalogTick((t) => t + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {!catalogLoading && !catalogError && filteredCatalog.length === 0 && (
            <div className={styles.stateBox}>
              <h2 className={styles.stateTitle}>No matching questions found</h2>
              <p className={styles.stateCopy}>
                Try clearing the difficulty chip or broadening your topic
                keyword.
              </p>
              <button
                type="button"
                className="action-button"
                onClick={handleClearFilters}
              >
                Show all questions
              </button>
            </div>
          )}

          {!catalogLoading && !catalogError && filteredCatalog.length > 0 && (
            <div className={styles.questionList}>
              {filteredCatalog.map((q) => {
                const feedback = feedbackByQuestion[q.id];
                const isBusy = submittingId === q.id;
                const isMulti =
                  q.question_type === "multi_select" || q.expects_multi_select;
                const isNumericInput = Boolean(q.has_numerical_input);
                const selectedSet = multiSelections[q.id] ?? [];
                const numVal = numericInputs[q.id] ?? "";
                return (
                  <article key={q.id} className={styles.card}>
                    <div className={styles.cardMetaRow}>
                      <div className={styles.cardMetaLeft}>
                        <p className={styles.cardContext}>
                          Sem {q.semester_number} · {q.topic_title} ·{" "}
                          <span className="mono">{q.code}</span> ·{" "}
                          {q.question_type.replace(/_/g, " ")} · {q.marks ?? 1}{" "}
                          {(q.marks ?? 1) === 1 ? "mark" : "marks"}
                        </p>
                      </div>
                      <div className={styles.cardMetaLeft}>
                        <span className={difficultyClass(q.difficulty)}>
                          {q.difficulty}
                        </span>
                        {q.is_demo && (
                          <span className="meta-pill meta-pill-demo">Demo</span>
                        )}
                      </div>
                    </div>

                    <h2 className={styles.prompt}>
                      <MathText text={q.prompt} />
                    </h2>

                    {isMulti ? (
                      <div
                        className={styles.options}
                        role="group"
                        aria-label={`${q.prompt} (select all that apply)`}
                      >
                        {q.options.map((opt, idx) => {
                          const checked = selectedSet.includes(idx);
                          return (
                            <label
                              key={`${q.id}-${idx}`}
                              className={
                                checked
                                  ? `${styles.optionButton} ${styles.optionCorrect}`
                                  : styles.optionButton
                              }
                              style={{ cursor: "pointer" }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isBusy}
                                onChange={() =>
                                  setMultiSelections((prev) => {
                                    const cur = prev[q.id] ?? [];
                                    const next = cur.includes(idx)
                                      ? cur.filter((x) => x !== idx)
                                      : [...cur, idx];
                                    return { ...prev, [q.id]: next };
                                  })
                                }
                              />
                              <span className={styles.optionKey}>
                                {String.fromCharCode(65 + idx)}
                              </span>
                              <span>
                                <MathText text={opt} />
                              </span>
                            </label>
                          );
                        })}
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={isBusy || selectedSet.length === 0}
                          onClick={() =>
                            handleAnswerCatalogQuestion(q, null, {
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
                            setSubmitError(
                              "Enter a valid finite decimal or negative number.",
                            );
                            return;
                          }
                          void handleAnswerCatalogQuestion(q, null, {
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
                          aria-label={`Numerical answer for ${q.code}`}
                          className="workspace-tools-select"
                          placeholder="e.g. -2.5 or 42"
                          value={numVal}
                          onChange={(e) =>
                            setNumericInputs((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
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
                        className={styles.options}
                        role="group"
                        aria-label={q.prompt}
                      >
                        {q.options.map((opt, idx) => {
                          const chosen = feedback?.selectedIndex === idx;
                          let cls = styles.optionButton;
                          if (chosen && feedback) {
                            cls = feedback.isCorrect
                              ? `${styles.optionButton} ${styles.optionCorrect}`
                              : `${styles.optionButton} ${styles.optionIncorrect}`;
                          }
                          return (
                            <button
                              key={`${q.id}-${idx}`}
                              type="button"
                              disabled={isBusy}
                              aria-pressed={chosen}
                              className={cls}
                              onClick={() =>
                                handleAnswerCatalogQuestion(q, idx)
                              }
                            >
                              <span className={styles.optionKey}>
                                {String.fromCharCode(65 + idx)}
                              </span>
                              <span>
                                <MathText text={opt} />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {feedback && (
                      <div
                        className={
                          feedback.isCorrect
                            ? `${styles.feedbackWrap} ${styles.feedbackOk}`
                            : `${styles.feedbackWrap} ${styles.feedbackErr}`
                        }
                        role="status"
                      >
                        <div>
                          <strong>
                            {feedback.isCorrect ? "Correct." : "Not quite."}
                          </strong>{" "}
                          <span>
                            <MathText text={feedback.explanation} />
                          </span>
                        </div>
                        <div className={styles.feedbackFooter}>
                          <Link
                            href={`/learn/topics/${q.topic_slug}`}
                            className="inline-link"
                          >
                            Open topic: {q.topic_title} →
                          </Link>
                          {feedback.persisted ? (
                            <span className={styles.savedTag}>
                              Saved to account · XP evaluated server-side
                            </span>
                          ) : (
                            <span className={styles.demoTag}>
                              Demo mode — sign in to save attempts &amp; earn XP
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {!feedback && (
                      <div className={styles.feedbackFooter}>
                        <Link
                          href={`/learn/topics/${q.topic_slug}`}
                          className="inline-link"
                        >
                          Review {q.topic_title} →
                        </Link>
                        <button
                          type="button"
                          className="action-button"
                          onClick={() => {
                            setExactTopicSlug(q.topic_slug);
                            setTopicQuery(q.topic_slug);
                          }}
                        >
                          Filter this topic
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MISTAKE BANK */}
      {activeTab === "mistakes" && (
        <section
          id="panel-mistakes"
          role="tabpanel"
          aria-labelledby="tab-mistakes"
          className={styles.panel}
        >
          {authLoading ? (
            <div className={styles.skeletonCard} aria-busy="true">
              <div className={styles.skeletonBar} style={{ width: "45%" }} />
              <div className={styles.skeletonBar} style={{ width: "75%" }} />
            </div>
          ) : !user ? (
            <div className={styles.stateBox}>
              <h2 className={styles.stateTitle}>
                Sign in to access your Mistake Bank
              </h2>
              <p className={styles.stateCopy}>
                Every question whose most recent attempt was incorrect is
                collected here automatically so you can retry and clear it once
                mastered.
              </p>
              <div className={styles.modeActions}>
                <Link href="/login" className="action-button action-primary">
                  Sign in
                </Link>
                <Link href="/register" className="action-button">
                  Create account
                </Link>
              </div>
            </div>
          ) : (
            <>
              {visibleResolvedMistakes.length > 0 && (
                <div className={styles.resolvedList} role="status">
                  <p className={styles.sectionLabel}>Cleared in this session</p>
                  {visibleResolvedMistakes.map((item) => (
                    <article
                      key={item.questionId}
                      className={`${styles.card} ${styles.cardResolved}`}
                    >
                      <div className={styles.cardMetaRow}>
                        <strong>Resolved · Removed from Mistake Bank</strong>
                        <Link
                          href={`/learn/topics/${item.topicSlug}`}
                          className="inline-link"
                        >
                          {item.topicTitle} →
                        </Link>
                      </div>
                      <p className={styles.stateCopy}>{item.prompt}</p>
                      <p className={styles.stateCopy}>{item.explanation}</p>
                    </article>
                  ))}
                </div>
              )}

              {retryError && (
                <div className={styles.errorBox} role="alert">
                  <span>{retryError}</span>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setRetryError(null)}
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {mistakesLoading && !mistakesLoaded && (
                <div className={styles.skeletonList} aria-busy="true">
                  {[0, 1].map((idx) => (
                    <div key={idx} className={styles.skeletonCard}>
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "40%" }}
                      />
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "80%" }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {mistakesError && (
                <div className={styles.errorBox} role="alert">
                  <span>{mistakesError}</span>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setMistakesTick((t) => t + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}

              {!mistakesLoading && !mistakesError && mistakes.length === 0 && (
                <div className={styles.stateBox}>
                  <h2 className={styles.stateTitle}>
                    Your Mistake Bank is clear
                  </h2>
                  <p className={styles.stateCopy}>
                    No questions currently have an incorrect latest attempt.
                    Keep practicing in the Question Bank to test new topics.
                  </p>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setActiveTab("bank")}
                  >
                    Open Question Bank →
                  </button>
                </div>
              )}

              {!mistakesError && mistakes.length > 0 && (
                <div className={styles.questionList}>
                  {mistakes.map((item) => {
                    const chosen = selectedMistakeOption[item.question_id];
                    const fb = mistakeFeedback[item.question_id];
                    const busy = retryingId === item.question_id;
                    return (
                      <article key={item.question_id} className={styles.card}>
                        <div className={styles.cardMetaRow}>
                          <p className={styles.cardContext}>
                            {item.subject_title} · {item.topic_title} ·{" "}
                            <span className="mono">{item.question_code}</span>
                          </p>
                          <div className={styles.mistakeMeta}>
                            <span className={styles.wrongBadge}>
                              {item.wrong_attempts_count} wrong{" "}
                              {item.wrong_attempts_count === 1
                                ? "attempt"
                                : "attempts"}
                            </span>
                            <span className={difficultyClass(item.difficulty)}>
                              {item.difficulty}
                            </span>
                            <span>
                              Last: {formatTimestamp(item.last_submitted_at)}
                            </span>
                          </div>
                        </div>

                        <h2 className={styles.prompt}>{item.prompt}</h2>

                        <div
                          className={styles.options}
                          role="radiogroup"
                          aria-label={item.prompt}
                        >
                          {item.options.map((opt, idx) => {
                            const isSelected = chosen === idx;
                            return (
                              <button
                                key={`${item.question_id}-${idx}`}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                disabled={busy}
                                className={
                                  isSelected
                                    ? `${styles.optionButton} ${styles.optionChosen}`
                                    : styles.optionButton
                                }
                                onClick={() =>
                                  setSelectedMistakeOption((prev) => ({
                                    ...prev,
                                    [item.question_id]: idx,
                                  }))
                                }
                              >
                                <span className={styles.optionKey}>
                                  {String.fromCharCode(65 + idx)}
                                </span>
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className={styles.retryRow}>
                          <Link
                            href={`/learn/topics/${item.topic_slug}`}
                            className="inline-link"
                          >
                            Review {item.topic_title} →
                          </Link>
                          <button
                            type="button"
                            className="action-button action-primary"
                            disabled={busy || chosen === undefined}
                            onClick={() => handleRetryMistake(item)}
                          >
                            {busy ? "Checking..." : "Retry answer"}
                          </button>
                        </div>

                        {fb && (
                          <div
                            className={`${styles.feedbackWrap} ${styles.feedbackErr}`}
                            role="status"
                          >
                            <strong>Still incorrect.</strong>{" "}
                            <span>{fb.explanation}</span>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 3: ATTEMPT HISTORY */}
      {activeTab === "history" && (
        <section
          id="panel-history"
          role="tabpanel"
          aria-labelledby="tab-history"
          className={styles.panel}
        >
          {authLoading ? (
            <div className={styles.skeletonCard} aria-busy="true">
              <div className={styles.skeletonBar} style={{ width: "50%" }} />
              <div className={styles.skeletonBar} style={{ width: "90%" }} />
            </div>
          ) : !user ? (
            <div className={styles.stateBox}>
              <h2 className={styles.stateTitle}>
                Sign in to view your Attempt History
              </h2>
              <p className={styles.stateCopy}>
                Graded practice attempts are stored privately on your account so
                you can track accuracy over time.
              </p>
              <div className={styles.modeActions}>
                <Link href="/login" className="action-button action-primary">
                  Sign in
                </Link>
                <Link href="/register" className="action-button">
                  Create account
                </Link>
              </div>
            </div>
          ) : (
            <>
              {!attemptsLoading && !attemptsError && attempts.length > 0 && (
                <div className={styles.filterRow}>
                  <span className={styles.resultSummary}>
                    Showing latest {attempts.length} of {attemptsTotal} attempts
                  </span>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setAttemptsTick((t) => t + 1)}
                  >
                    Refresh
                  </button>
                </div>
              )}

              {attemptsLoading && (
                <div className={styles.skeletonList} aria-busy="true">
                  <div className={styles.skeletonCard}>
                    <div
                      className={styles.skeletonBar}
                      style={{ width: "100%" }}
                    />
                    <div
                      className={styles.skeletonBar}
                      style={{ width: "85%" }}
                    />
                    <div
                      className={styles.skeletonBar}
                      style={{ width: "70%" }}
                    />
                  </div>
                </div>
              )}

              {!attemptsLoading && attemptsError && (
                <div className={styles.errorBox} role="alert">
                  <span>{attemptsError}</span>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setAttemptsTick((t) => t + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}

              {!attemptsLoading && !attemptsError && attempts.length === 0 && (
                <div className={styles.stateBox}>
                  <h2 className={styles.stateTitle}>
                    No attempts recorded yet
                  </h2>
                  <p className={styles.stateCopy}>
                    Answer a question from the Question Bank or inside any topic
                    workspace to build your history.
                  </p>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setActiveTab("bank")}
                  >
                    Go to Question Bank →
                  </button>
                </div>
              )}

              {!attemptsLoading && !attemptsError && attempts.length > 0 && (
                <div className={styles.tableWrap}>
                  <table className={styles.historyTable}>
                    <thead>
                      <tr>
                        <th scope="col">Topic</th>
                        <th scope="col">Question</th>
                        <th scope="col">Result</th>
                        <th scope="col">Submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attempts.map((a) => (
                        <tr key={a.attempt_id}>
                          <td>
                            <Link
                              href={`/learn/topics/${a.topic_slug}`}
                              className="inline-link"
                            >
                              {a.topic_title}
                            </Link>
                          </td>
                          <td>{a.question_prompt}</td>
                          <td
                            className={
                              a.is_correct ? styles.resultOk : styles.resultErr
                            }
                          >
                            {a.is_correct ? "correct" : "incorrect"}
                          </td>
                          <td className={styles.timestampCell}>
                            {formatTimestamp(a.submitted_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  AttemptHistoryItem,
  MistakeItem,
  PracticeCatalogItem,
  SemesterSummary,
  SpecializationSummary,
  SubjectSummary,
} from "@kikiza/contracts";
import { useAuth } from "@/components/AuthProvider";
import { MathText } from "@/components/MathText";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import { SPECIALIZATION_STORAGE_KEY } from "@/components/SubjectCatalogFilter";
import {
  ApiError,
  checkDemoPracticeAnswer,
  fetchMyAttempts,
  fetchSemesters,
  fetchSemesterSubjects,
  fetchSpecializations,
  submitQuestionAttempt,
} from "@/lib/api";
import { fetchMyMistakes, fetchPracticeCatalog } from "@/lib/cycle2-api";
import styles from "./practice.module.css";

type HubTab = "bank" | "mistakes" | "history";
type DifficultyTier = "all" | "easy" | "medium" | "hard";

const DIFFICULTY_PILLS: ReadonlyArray<{
  value: DifficultyTier;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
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

function matchesDifficultyTier(
  difficulty: string,
  tier: DifficultyTier,
): boolean {
  if (tier === "all") return true;
  if (tier === "easy") {
    return difficulty === "introductory" || difficulty === "foundational";
  }
  if (tier === "medium") return difficulty === "intermediate";
  return difficulty === "advanced";
}

function difficultyLabel(difficulty: string): string {
  if (difficulty === "introductory" || difficulty === "foundational") {
    return "Easy";
  }
  if (difficulty === "intermediate") return "Medium";
  return "Hard";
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

  // --- Curriculum hierarchy state (Sem 1-8 -> Subjects -> Questions) ---
  const [semesters, setSemesters] = useState<SemesterSummary[]>([]);
  const [specializations, setSpecializations] = useState<
    SpecializationSummary[]
  >([]);
  const [selectedSpec, setSelectedSpec] = useState<string>("");
  const [semestersLoaded, setSemestersLoaded] = useState(false);
  const [semestersError, setSemestersError] = useState<string | null>(null);
  const [selectedSemNum, setSelectedSemNum] = useState<number>(1);
  const [subjectsBySem, setSubjectsBySem] = useState<
    Record<number, SubjectSummary[]>
  >({});
  const [subjectsError, setSubjectsError] = useState<string | null>(null);
  const [questionCountsBySubject, setQuestionCountsBySubject] = useState<
    Record<string, number>
  >({});

  const [selectedSubject, setSelectedSubject] = useState<SubjectSummary | null>(
    null,
  );
  const [difficulty, setDifficulty] = useState<DifficultyTier>("all");

  // --- Questions for selected subject ---
  const [subjectTick, setSubjectTick] = useState<number>(0);
  const catalogRequestKey = selectedSubject
    ? `${selectedSubject.slug}|${subjectTick}`
    : "";
  const [catalogResult, setCatalogResult] = useState<{
    key: string;
    items: PracticeCatalogItem[];
    error: string | null;
  }>({ key: "", items: [], error: null });

  const catalogLoading =
    Boolean(selectedSubject) && catalogResult.key !== catalogRequestKey;
  const catalogError =
    selectedSubject && !catalogLoading ? catalogResult.error : null;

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

  // Load semesters and specializations once.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchSemesters(controller.signal),
      fetchSpecializations(controller.signal).catch(() => ({
        items: [] as SpecializationSummary[],
        total: 0,
      })),
    ])
      .then(([res, specRes]) => {
        if (controller.signal.aborted) return;
        const sorted = [...res.items].sort(
          (a, b) => a.semester_number - b.semester_number,
        );
        setSemesters(sorted);
        setSpecializations(specRes.items);
        if (specRes.items.length > 0) {
          let saved = "";
          try {
            saved =
              window.localStorage.getItem(SPECIALIZATION_STORAGE_KEY) ?? "";
          } catch {
            saved = "";
          }
          const matched =
            saved && specRes.items.some((s) => s.slug === saved)
              ? saved
              : (specRes.items.find((s) => s.subject_count > 0)?.slug ??
                specRes.items[0]?.slug ??
                "");
          setSelectedSpec(matched);
        }
        setSemestersLoaded(true);
        setSemestersError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSemestersLoaded(true);
        setSemestersError(
          err instanceof ApiError
            ? err.message
            : "Unable to load curriculum semesters.",
        );
      });
    return () => controller.abort();
  }, []);

  const handleSelectSpec = (slug: string) => {
    setSelectedSpec(slug);
    setSelectedSubject(null);
    setDifficulty("all");
    try {
      window.localStorage.setItem(SPECIALIZATION_STORAGE_KEY, slug);
    } catch {
      // Ignore storage quota/privacy failures.
    }
  };

  // Load subjects for the active semester when needed.
  const activeSemester = useMemo(
    () => semesters.find((s) => s.semester_number === selectedSemNum) ?? null,
    [semesters, selectedSemNum],
  );

  useEffect(() => {
    if (!activeSemester) return;
    if (subjectsBySem[activeSemester.semester_number]) return;

    const controller = new AbortController();
    fetchSemesterSubjects(activeSemester.id, controller.signal)
      .then(async (res) => {
        if (controller.signal.aborted) return;
        setSubjectsBySem((prev) => ({
          ...prev,
          [activeSemester.semester_number]: res.items,
        }));
        setSubjectsError(null);

        // Fetch exact question count per subject in parallel (limit=1 returns `total`).
        const countEntries = await Promise.all(
          res.items.map(async (subj) => {
            try {
              const cat = await fetchPracticeCatalog(
                { subjectSlug: subj.slug, limit: 1 },
                controller.signal,
              );
              return [subj.slug, cat.total] as const;
            } catch {
              return [subj.slug, 0] as const;
            }
          }),
        );
        if (controller.signal.aborted) return;
        setQuestionCountsBySubject((prev) => {
          const next = { ...prev };
          for (const [slug, total] of countEntries) next[slug] = total;
          return next;
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSubjectsError(
          err instanceof ApiError
            ? err.message
            : "Unable to load subjects for this semester.",
        );
      });
    return () => controller.abort();
  }, [activeSemester, subjectsBySem]);

  // Load questions for the selected subject.
  useEffect(() => {
    if (!selectedSubject) return;
    const controller = new AbortController();
    const requestKey = catalogRequestKey;

    fetchPracticeCatalog(
      { subjectSlug: selectedSubject.slug, limit: 100 },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setCatalogResult({ key: requestKey, items: res.items, error: null });
        setQuestionCountsBySubject((prev) => ({
          ...prev,
          [selectedSubject.slug]: res.total,
        }));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCatalogResult({
          key: requestKey,
          items: [],
          error:
            err instanceof ApiError
              ? err.message
              : "Unable to load practice questions.",
        });
      });

    return () => controller.abort();
  }, [selectedSubject, catalogRequestKey]);

  // Load Mistake Bank for signed-in users.
  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    const requestKey = mistakesRequestKey;

    fetchMyMistakes(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setMistakesResult({ key: requestKey, items: res.items, error: null });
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

  // Load Attempt History when signed in and History tab is active.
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

  const activeSubjects = useMemo(
    () => subjectsBySem[selectedSemNum] ?? [],
    [subjectsBySem, selectedSemNum],
  );
  const showSpecSelector = specializations.length > 0 && selectedSemNum >= 3;
  const activeSpecObj = useMemo(
    () => specializations.find((s) => s.slug === selectedSpec) ?? null,
    [specializations, selectedSpec],
  );
  const corePracticeSubjects = useMemo(
    () =>
      showSpecSelector
        ? activeSubjects.filter(
            (s) => s.subject_track_type !== "specialization",
          )
        : activeSubjects,
    [activeSubjects, showSpecSelector],
  );
  const specPracticeSubjects = useMemo(
    () =>
      showSpecSelector && selectedSpec
        ? activeSubjects.filter(
            (s) =>
              s.subject_track_type === "specialization" &&
              (s.specialization_slugs ?? []).includes(selectedSpec),
          )
        : [],
    [activeSubjects, showSpecSelector, selectedSpec],
  );
  const subjectsLoading =
    Boolean(activeSemester) && !subjectsBySem[selectedSemNum] && !subjectsError;

  const groupedByTopic = useMemo(() => {
    const sourceItems = selectedSubject ? catalogResult.items : [];
    const filtered = sourceItems.filter((q) =>
      matchesDifficultyTier(q.difficulty, difficulty),
    );
    const map = new Map<
      string,
      {
        topicSlug: string;
        topicTitle: string;
        questions: PracticeCatalogItem[];
      }
    >();
    for (const q of filtered) {
      const existing = map.get(q.topic_slug);
      if (existing) existing.questions.push(q);
      else {
        map.set(q.topic_slug, {
          topicSlug: q.topic_slug,
          topicTitle: q.topic_title,
          questions: [q],
        });
      }
    }
    return Array.from(map.values());
  }, [selectedSubject, catalogResult.items, difficulty]);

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
      <div className={styles.hubTopRow}>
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
            By Semester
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

        {!authLoading && !user && (
          <span className={styles.modeNote}>
            <span>Guest mode</span>
            <Link href="/login" className={styles.modeLink}>
              Sign in to save
            </Link>
          </span>
        )}
      </div>

      {/* TAB 1: SEMESTER -> SUBJECT -> QUESTIONS */}
      {activeTab === "bank" && (
        <section
          id="panel-bank"
          role="tabpanel"
          aria-labelledby="tab-bank"
          className={styles.panel}
        >
          {/* Semester 1-8 segmented pill bar */}
          <div
            className={styles.semesterBar}
            role="group"
            aria-label="Select semester"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => {
              const active = selectedSemNum === num;
              return (
                <button
                  key={num}
                  type="button"
                  aria-pressed={active}
                  className={
                    active
                      ? `${styles.semPill} ${styles.semPillActive}`
                      : styles.semPill
                  }
                  onClick={() => {
                    setSelectedSemNum(num);
                    setSelectedSubject(null);
                    setDifficulty("all");
                  }}
                >
                  Sem {num}
                </button>
              );
            })}
          </div>

          {showSpecSelector && (
            <div
              className="spec-selector-row"
              role="group"
              aria-label="Select specialization track"
              data-testid="practice-specialization-bar"
              style={{ marginBottom: "0.25rem" }}
            >
              <span className="spec-selector-label mono">TRACK</span>
              <div className="spec-selector-scroll">
                {specializations.map((spec) => {
                  const active = spec.slug === selectedSpec;
                  return (
                    <button
                      key={spec.slug}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectSpec(spec.slug)}
                      className={
                        active
                          ? "spec-pill spec-pill-active"
                          : spec.subject_count === 0
                            ? "spec-pill spec-pill-muted"
                            : "spec-pill"
                      }
                      title={spec.name}
                    >
                      {spec.short_name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!selectedSubject ? (
            <>
              {semestersError && (
                <div className={styles.errorBox} role="alert">
                  <span>{semestersError}</span>
                </div>
              )}

              {!semestersLoaded || subjectsLoading ? (
                <div className={styles.subjectGrid} aria-busy="true">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className={styles.skeletonCard}>
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "36%" }}
                      />
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "80%" }}
                      />
                    </div>
                  ))}
                </div>
              ) : subjectsError ? (
                <div className={styles.errorBox} role="alert">
                  <span>{subjectsError}</span>
                </div>
              ) : activeSubjects.length === 0 ? (
                <div className={styles.stateBox}>
                  <h2 className={styles.stateTitle}>
                    No subjects published for Semester {selectedSemNum}
                  </h2>
                </div>
              ) : showSpecSelector ? (
                <div
                  className="spec-sections-stack"
                  data-testid="practice-subject-grid"
                  style={{ marginTop: 0 }}
                >
                  {corePracticeSubjects.length > 0 && (
                    <div className="spec-section-block">
                      <h2 className="spec-section-heading mono">
                        Core Subjects
                      </h2>
                      <div className={styles.subjectGrid}>
                        {corePracticeSubjects.map((subj) => {
                          const qCount = questionCountsBySubject[subj.slug];
                          return (
                            <SpotlightCard
                              key={subj.id}
                              className={styles.subjectSpot}
                            >
                              <button
                                type="button"
                                className={styles.subjectCard}
                                onClick={() => {
                                  setSelectedSubject(subj);
                                  setDifficulty("all");
                                  setSubmitError(null);
                                }}
                              >
                                <div className={styles.subjectCardTop}>
                                  <span className={styles.subjectCode}>
                                    {subj.code}
                                  </span>
                                  <span className={styles.subjectCount}>
                                    {typeof qCount === "number"
                                      ? `${qCount} question${qCount === 1 ? "" : "s"}`
                                      : `${subj.topic_count} topic${subj.topic_count === 1 ? "" : "s"}`}
                                  </span>
                                </div>
                                <h3 className={styles.subjectTitle}>
                                  {subj.title}
                                </h3>
                              </button>
                            </SpotlightCard>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeSpecObj && (
                    <div className="spec-section-block">
                      <h2 className="spec-section-heading spec-section-heading-accent mono">
                        {activeSpecObj.short_name} Subjects
                      </h2>
                      {specPracticeSubjects.length > 0 ? (
                        <div className={styles.subjectGrid}>
                          {specPracticeSubjects.map((subj) => {
                            const qCount = questionCountsBySubject[subj.slug];
                            return (
                              <SpotlightCard
                                key={subj.id}
                                className={styles.subjectSpot}
                              >
                                <button
                                  type="button"
                                  className={styles.subjectCard}
                                  onClick={() => {
                                    setSelectedSubject(subj);
                                    setDifficulty("all");
                                    setSubmitError(null);
                                  }}
                                >
                                  <div className={styles.subjectCardTop}>
                                    <span className={styles.subjectCode}>
                                      {subj.code}
                                    </span>
                                    <span className={styles.subjectCount}>
                                      {typeof qCount === "number"
                                        ? `${qCount} question${qCount === 1 ? "" : "s"}`
                                        : `${subj.topic_count} topic${subj.topic_count === 1 ? "" : "s"}`}
                                    </span>
                                  </div>
                                  <h3 className={styles.subjectTitle}>
                                    {subj.title}
                                  </h3>
                                </button>
                              </SpotlightCard>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="spec-coming-soon">
                          {activeSpecObj.name} track practice sets for Semester{" "}
                          {selectedSemNum} are scheduled for the next wave.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={styles.subjectGrid}
                  data-testid="practice-subject-grid"
                >
                  {activeSubjects.map((subj) => {
                    const qCount = questionCountsBySubject[subj.slug];
                    return (
                      <SpotlightCard
                        key={subj.id}
                        className={styles.subjectSpot}
                      >
                        <button
                          type="button"
                          className={styles.subjectCard}
                          onClick={() => {
                            setSelectedSubject(subj);
                            setDifficulty("all");
                            setSubmitError(null);
                          }}
                        >
                          <div className={styles.subjectCardTop}>
                            <span className={styles.subjectCode}>
                              {subj.code}
                            </span>
                            <span className={styles.subjectCount}>
                              {typeof qCount === "number"
                                ? `${qCount} question${qCount === 1 ? "" : "s"}`
                                : `${subj.topic_count} topic${subj.topic_count === 1 ? "" : "s"}`}
                            </span>
                          </div>
                          <h2 className={styles.subjectTitle}>{subj.title}</h2>
                        </button>
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className={styles.subjectBar}>
                <div className={styles.subjectHeaderLeft}>
                  <button
                    type="button"
                    className={styles.backBtn}
                    onClick={() => {
                      setSelectedSubject(null);
                      setSubmitError(null);
                    }}
                  >
                    ← Sem {selectedSemNum}
                  </button>
                  <h2 className={styles.activeSubjectTitle}>
                    {selectedSubject.code} · {selectedSubject.title}
                  </h2>
                </div>

                <div
                  className={styles.chipGroup}
                  role="group"
                  aria-label="Filter by difficulty"
                >
                  {DIFFICULTY_PILLS.map((opt) => (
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
                        style={{ width: "30%" }}
                      />
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "84%" }}
                      />
                      <div
                        className={styles.skeletonBar}
                        style={{ width: "60%" }}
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
                    onClick={() => setSubjectTick((t) => t + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}

              {!catalogLoading &&
                !catalogError &&
                groupedByTopic.length === 0 && (
                  <div className={styles.stateBox}>
                    <h3 className={styles.stateTitle}>
                      No questions match this filter
                    </h3>
                    {difficulty !== "all" && (
                      <button
                        type="button"
                        className={styles.backBtn}
                        onClick={() => setDifficulty("all")}
                      >
                        Show all difficulties
                      </button>
                    )}
                  </div>
                )}

              {!catalogLoading &&
                !catalogError &&
                groupedByTopic.length > 0 && (
                  <div className={styles.questionList}>
                    {groupedByTopic.map((group) => (
                      <div
                        key={group.topicSlug}
                        className={styles.topicSection}
                      >
                        <div className={styles.topicGroupHeader}>
                          <h3 className={styles.topicGroupTitle}>
                            {group.topicTitle}
                          </h3>
                          <Link
                            href={`/learn/topics/${group.topicSlug}`}
                            className={styles.topicGroupLink}
                          >
                            Open lesson →
                          </Link>
                        </div>

                        {group.questions.map((q) => {
                          const feedback = feedbackByQuestion[q.id];
                          const isBusy = submittingId === q.id;
                          const isMulti =
                            q.question_type === "multi_select" ||
                            q.expects_multi_select;
                          const isNumericInput = Boolean(q.has_numerical_input);
                          const selectedSet = multiSelections[q.id] ?? [];
                          const numVal = numericInputs[q.id] ?? "";
                          return (
                            <article key={q.id} className={styles.card}>
                              <div className={styles.cardMetaRow}>
                                <p className={styles.cardContext}>
                                  <span className="mono">{q.code}</span> ·{" "}
                                  {q.question_type.replace(/_/g, " ")} ·{" "}
                                  {q.marks ?? 1}{" "}
                                  {(q.marks ?? 1) === 1 ? "mark" : "marks"}
                                </p>
                                <span className={difficultyClass(q.difficulty)}>
                                  {difficultyLabel(q.difficulty)}
                                </span>
                              </div>

                              <h4 className={styles.prompt}>
                                <MathText text={q.prompt} />
                              </h4>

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
                                            ? `${styles.optionButton} ${styles.optionChosen}`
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
                                    className="action-button action-primary"
                                    disabled={
                                      isBusy || selectedSet.length === 0
                                    }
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
                                    if (
                                      !numVal.trim() ||
                                      !Number.isFinite(parsed)
                                    ) {
                                      setSubmitError(
                                        "Enter a valid finite decimal or negative number.",
                                      );
                                      return;
                                    }
                                    void handleAnswerCatalogQuestion(q, null, {
                                      submittedNumerical: parsed,
                                    });
                                  }}
                                  className={styles.numForm}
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
                                    className="action-button action-primary"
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
                                    const chosen =
                                      feedback?.selectedIndex === idx;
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
                                      {feedback.isCorrect
                                        ? "Correct."
                                        : "Not quite."}
                                    </strong>{" "}
                                    <span>
                                      <MathText text={feedback.explanation} />
                                    </span>
                                  </div>
                                  <div className={styles.feedbackFooter}>
                                    {feedback.persisted ? (
                                      <span className={styles.savedTag}>
                                        Saved to account
                                      </span>
                                    ) : (
                                      <span className={styles.demoTag}>
                                        Guest mode
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
            </>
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
                Questions whose latest attempt was incorrect are collected here
                so you can retry and clear them.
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
                        <strong>Resolved</strong>
                        <Link
                          href={`/learn/topics/${item.topicSlug}`}
                          className={styles.topicGroupLink}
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
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setActiveTab("bank")}
                  >
                    Browse by semester →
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
                              {difficultyLabel(item.difficulty)}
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
                            className={styles.topicGroupLink}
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
                <div className={styles.subjectBar}>
                  <span className={styles.cardContext}>
                    Latest {attempts.length} of {attemptsTotal} attempts
                  </span>
                  <button
                    type="button"
                    className={styles.backBtn}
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
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setActiveTab("bank")}
                  >
                    Browse by semester →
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
                              className={styles.topicGroupLink}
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

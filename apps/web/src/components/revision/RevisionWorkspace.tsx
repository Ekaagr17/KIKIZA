"use client";

import Link from "next/link";
import {
  FormEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import type {
  ReviewCardResponse,
  ReviewHistoryItem,
  RevisionCardResponse,
} from "@kikiza/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import {
  createRevisionCard,
  fetchDueRevisionCards,
  fetchRevisionCards,
  fetchRevisionReviews,
  reviewRevisionCard,
} from "@/lib/cycle2-api";
import styles from "./revision.module.css";

type RevisionTab = "due" | "all" | "history";
type CardFilter = "all" | "shared" | "personal";
type CardDifficulty =
  "introductory" | "foundational" | "intermediate" | "advanced";

interface QualityOption {
  value: 0 | 1 | 2 | 3 | 4 | 5;
  label: string;
  tone: "fail" | "hard" | "good";
}

const QUALITY_OPTIONS: QualityOption[] = [
  { value: 0, label: "Blackout", tone: "fail" },
  { value: 1, label: "Wrong", tone: "fail" },
  { value: 2, label: "Hard recall", tone: "fail" },
  { value: 3, label: "Struggled", tone: "hard" },
  { value: 4, label: "Good", tone: "good" },
  { value: 5, label: "Perfect", tone: "good" },
];

const QUALITY_LABEL_BY_VALUE = new Map<number, string>(
  QUALITY_OPTIONS.map((opt) => [opt.value, opt.label]),
);

const DEFAULT_TOPIC_SUGGESTIONS = ["binary-search", "linear-search"];

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDueDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatQualityToneClass(quality: number): string {
  if (quality <= 2) return styles.qualityFail ?? "";
  if (quality === 3) return styles.qualityHard ?? "";
  return styles.qualityGood ?? "";
}

function formatQualityBadgeClass(quality: number): string {
  if (quality <= 2) return styles.badgeErr ?? "";
  if (quality === 3) return styles.badgeWarn ?? "";
  return styles.badgeGrounded ?? "";
}

export function RevisionWorkspace() {
  const { user, csrfToken, isLoading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<RevisionTab>("due");
  const [cardFilter, setCardFilter] = useState<CardFilter>("all");

  const [dueCards, setDueCards] = useState<RevisionCardResponse[]>([]);
  const [allCards, setAllCards] = useState<RevisionCardResponse[]>([]);
  const [reviews, setReviews] = useState<ReviewHistoryItem[]>([]);
  const [reviewsTotal, setReviewsTotal] = useState<number>(0);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [lastReviewFeedback, setLastReviewFeedback] = useState<{
    cardFront: string;
    result: ReviewCardResponse;
  } | null>(null);

  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(
    () => new Set(),
  );

  // Create Personal Card panel state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [topicSlug, setTopicSlug] = useState("binary-search");
  const [difficulty, setDifficulty] = useState<CardDifficulty>("foundational");
  const [frontText, setFrontText] = useState("");
  const [backText, setBackText] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  const topicSlugId = useId();
  const difficultyId = useId();
  const frontTextId = useId();
  const backTextId = useId();
  const createHeadingId = useId();

  const loadAllData = useCallback(async (signal?: AbortSignal) => {
    setIsLoadingData(true);
    setLoadError(null);
    try {
      const [dueRes, allRes, historyRes] = await Promise.all([
        fetchDueRevisionCards(undefined, signal),
        fetchRevisionCards(undefined, signal),
        fetchRevisionReviews(30, signal),
      ]);
      if (signal?.aborted) return;
      setDueCards(dueRes.items);
      setAllCards(allRes.items);
      setReviews(historyRes.items);
      setReviewsTotal(historyRes.total);
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof ApiError && err.status === 401) {
        setLoadError("Your session expired. Please sign in again.");
      } else if (err instanceof ApiError) {
        setLoadError(err.message);
      } else {
        setLoadError("Failed to load revision data from the server.");
      }
    } finally {
      if (!signal?.aborted) setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    Promise.all([
      fetchDueRevisionCards(undefined, controller.signal),
      fetchRevisionCards(undefined, controller.signal),
      fetchRevisionReviews(30, controller.signal),
    ])
      .then(([dueRes, allRes, historyRes]) => {
        if (controller.signal.aborted) return;
        setDueCards(dueRes.items);
        setAllCards(allRes.items);
        setReviews(historyRes.items);
        setReviewsTotal(historyRes.total);
        setLoadError(null);
        setIsLoadingData(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          setLoadError("Your session expired. Please sign in again.");
        } else if (err instanceof ApiError) {
          setLoadError(err.message);
        } else {
          setLoadError("Failed to load revision data from the server.");
        }
        setIsLoadingData(false);
      });
    return () => controller.abort();
  }, [authLoading, user]);

  // Close Create panel on Escape
  useEffect(() => {
    if (!isCreateOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsCreateOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCreateOpen]);

  const currentCard = dueCards[0] ?? null;

  const submitReview = useCallback(
    async (card: RevisionCardResponse, quality: number) => {
      if (isSubmittingReview) return;
      setReviewError(null);
      if (!csrfToken) {
        setReviewError(
          "Session token unavailable. Please refresh or sign in again.",
        );
        return;
      }

      setIsSubmittingReview(true);
      try {
        const result = await reviewRevisionCard(card.id, quality, csrfToken);
        setLastReviewFeedback({ cardFront: card.front_text, result });
        setAnswerRevealed(false);
        await loadAllData();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setReviewError("Your session expired. Please sign in again.");
        } else if (err instanceof ApiError) {
          setReviewError(err.message);
        } else {
          setReviewError("Could not submit recall rating. Please try again.");
        }
      } finally {
        setIsSubmittingReview(false);
      }
    },
    [csrfToken, isSubmittingReview, loadAllData],
  );

  // Optional keyboard shortcuts during Due Queue review (safe against inputs/buttons)
  useEffect(() => {
    if (
      authLoading ||
      !user ||
      activeTab !== "due" ||
      isCreateOpen ||
      !currentCard
    ) {
      return;
    }

    const activeCard = currentCard;

    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (!answerRevealed && e.code === "Space") {
        e.preventDefault();
        setAnswerRevealed(true);
        return;
      }

      if (answerRevealed && /^[0-5]$/.test(e.key) && !isSubmittingReview) {
        e.preventDefault();
        void submitReview(activeCard, Number(e.key));
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    authLoading,
    user,
    activeTab,
    isCreateOpen,
    currentCard,
    answerRevealed,
    isSubmittingReview,
    submitReview,
  ]);

  const personalCount = useMemo(
    () => allCards.filter((card) => card.is_personal).length,
    [allCards],
  );
  const sharedCount = useMemo(
    () => allCards.filter((card) => !card.is_personal).length,
    [allCards],
  );

  const filteredCards = useMemo(() => {
    if (cardFilter === "shared") return allCards.filter((c) => !c.is_personal);
    if (cardFilter === "personal") return allCards.filter((c) => c.is_personal);
    return allCards;
  }, [allCards, cardFilter]);

  const topicSuggestions = useMemo(() => {
    const seen = new Set<string>(DEFAULT_TOPIC_SUGGESTIONS);
    for (const card of allCards) {
      seen.add(card.topic_slug);
    }
    return Array.from(seen).slice(0, 8);
  }, [allCards]);

  function toggleCardBack(cardId: string) {
    setExpandedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);

    const slug = topicSlug.trim();
    const front = frontText.trim();
    const back = backText.trim();
    if (!slug || !front || !back) {
      setCreateError("Topic slug, front prompt, and back answer are required.");
      return;
    }
    if (!csrfToken) {
      setCreateError(
        "Session token unavailable. Please refresh or sign in again.",
      );
      return;
    }

    setIsCreating(true);
    try {
      const created = await createRevisionCard(
        {
          topic_slug: slug,
          front_text: front,
          back_text: back,
          difficulty,
        },
        csrfToken,
      );
      setFrontText("");
      setBackText("");
      setIsCreateOpen(false);
      setCreateSuccess(
        `Created personal card for ${created.topic_title}. It is now in your due queue.`,
      );
      setAnswerRevealed(false);
      await loadAllData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setCreateError(
          `Topic "${slug}" was not found. Use an existing published topic slug such as binary-search or linear-search.`,
        );
      } else if (err instanceof ApiError && err.status === 401) {
        setCreateError("Your session expired. Please sign in again.");
      } else if (err instanceof ApiError) {
        setCreateError(err.message);
      } else {
        setCreateError("Could not create card. Please try again.");
      }
    } finally {
      setIsCreating(false);
    }
  }

  // --- Auth Loading State ---
  if (authLoading) {
    return (
      <div className={styles.workspace}>
        <div className={styles.introRow}>
          <div className={styles.introMain}>
            <p className="eyebrow">Spaced Repetition · SM-2</p>
            <h1 className="page-title">Revision Queue</h1>
          </div>
        </div>
        <div
          className={styles.skeletonBlock}
          aria-live="polite"
          aria-busy="true"
        >
          <div className="skeleton-line skeleton-wide" />
          <div className="skeleton-line skeleton-narrow" />
        </div>
      </div>
    );
  }

  // --- Signed-Out State ---
  if (!user) {
    return (
      <div className={styles.workspace}>
        <div className={styles.introRow}>
          <div className={styles.introMain}>
            <p className="eyebrow">Spaced Repetition · SM-2</p>
            <h1 className="page-title">Revision Queue</h1>
            <p className="hero-copy">
              Retain algorithms, invariants, and complexity trade-offs with
              evidence-based SM-2 scheduling backed by an append-only review
              log.
            </p>
          </div>
        </div>

        <section className={styles.signedOutPanel}>
          <h2 className={styles.signedOutHeading}>How SM-2 Scheduling Works</h2>
          <p className="muted-note" style={{ marginTop: 0 }}>
            Every flashcard tracks your repetition count, current interval in
            days, and ease factor (minimum 1.30). After revealing the answer,
            rate recall quality from 0 to 5 — missed cards reset promptly while
            confident recalls stretch further into the future.
          </p>

          <ul className={styles.sm2ScaleList}>
            {QUALITY_OPTIONS.map((opt) => (
              <li key={opt.value} className={styles.sm2ScaleItem}>
                <span className={styles.sm2ScaleKey}>{opt.value}</span>
                <span>{opt.label}</span>
              </li>
            ))}
          </ul>

          <div className="hero-actions" style={{ marginTop: 0 }}>
            <Link
              href="/login?next=/revision"
              className="action-button action-primary"
            >
              Sign in to review cards
            </Link>
            <Link href="/learn" className="action-button">
              Browse published topics
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.workspace}>
      <header className={styles.introRow}>
        <div className={styles.introMain}>
          <p className="eyebrow">Spaced Repetition · SM-2</p>
          <h1 className="page-title">Revision Queue</h1>
          <p className="hero-copy">
            Review shared published cards and your personal study cards using
            SM-2 recall intervals. Every review is recorded in an immutable
            history log.
          </p>
        </div>
        <div className={styles.introActions}>
          <button
            type="button"
            className={
              isCreateOpen ? "action-button" : "action-button action-primary"
            }
            aria-expanded={isCreateOpen}
            onClick={() => {
              setCreateError(null);
              setCreateSuccess(null);
              setIsCreateOpen((prev) => !prev);
            }}
          >
            {isCreateOpen ? "Close Card Form" : "Create Personal Card"}
          </button>
        </div>
      </header>

      {/* Create Personal Card Drawer/Panel */}
      {isCreateOpen && (
        <section
          className={styles.createBackdrop}
          role="dialog"
          aria-modal="false"
          aria-labelledby={createHeadingId}
        >
          <div className={styles.createHeader}>
            <div>
              <h2 id={createHeadingId} className={styles.createTitle}>
                Create Personal Card
              </h2>
              <p className="muted-note" style={{ marginTop: "0.25rem" }}>
                Personal cards are private to your account and scheduled
                alongside shared published curriculum cards.
              </p>
            </div>
            <button
              type="button"
              className="action-button"
              onClick={() => setIsCreateOpen(false)}
            >
              Cancel
            </button>
          </div>

          <form
            onSubmit={handleCreateSubmit}
            className={styles.formStack}
            noValidate
          >
            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor={topicSlugId} className={styles.label}>
                  Topic Slug
                </label>
                <input
                  id={topicSlugId}
                  type="text"
                  className={styles.input}
                  value={topicSlug}
                  onChange={(e) => setTopicSlug(e.target.value)}
                  placeholder="binary-search"
                  maxLength={120}
                  required
                />
                <div className={styles.suggestionRow}>
                  <span className={styles.suggestionLabel}>Quick pick:</span>
                  {topicSuggestions.map((slug) => (
                    <button
                      key={slug}
                      type="button"
                      className={
                        topicSlug.trim() === slug
                          ? `${styles.chipButton} ${styles.chipButtonActive}`
                          : styles.chipButton
                      }
                      onClick={() => setTopicSlug(slug)}
                    >
                      {slug}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.field}>
                <label htmlFor={difficultyId} className={styles.label}>
                  Difficulty
                </label>
                <select
                  id={difficultyId}
                  className={styles.select}
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as CardDifficulty)
                  }
                >
                  <option value="introductory">Introductory</option>
                  <option value="foundational">Foundational</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor={frontTextId} className={styles.label}>
                Front Prompt
              </label>
              <textarea
                id={frontTextId}
                className={styles.textarea}
                value={frontText}
                onChange={(e) => setFrontText(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Write the question or invariant prompt..."
                required
              />
              <div className={styles.fieldFooter}>
                <span>Keep the prompt focused on a single concept.</span>
                <span className="mono">{frontText.length}/2000</span>
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor={backTextId} className={styles.label}>
                Back Answer
              </label>
              <textarea
                id={backTextId}
                className={styles.textarea}
                value={backText}
                onChange={(e) => setBackText(e.target.value)}
                maxLength={4000}
                rows={4}
                placeholder="Write the precise explanation, complexity, or proof sketch..."
                required
              />
              <div className={styles.fieldFooter}>
                <span>Displayed only after you click Show Answer.</span>
                <span className="mono">{backText.length}/4000</span>
              </div>
            </div>

            {createError && (
              <div
                className={`${styles.notice} ${styles.noticeErr}`}
                role="alert"
              >
                {createError}
              </div>
            )}

            <div className={styles.formActions}>
              <button
                type="button"
                className="action-button"
                onClick={() => setIsCreateOpen(false)}
                disabled={isCreating}
              >
                Close
              </button>
              <button
                type="submit"
                className="action-button action-primary"
                disabled={isCreating}
              >
                {isCreating ? "Saving card..." : "Save Personal Card"}
              </button>
            </div>
          </form>
        </section>
      )}

      {createSuccess && (
        <div
          className={`${styles.notice} ${styles.noticeOk}`}
          role="status"
          aria-live="polite"
        >
          {createSuccess}
        </div>
      )}

      {/* Real backend stats strip */}
      <section className={styles.statsGrid} aria-label="Revision summary">
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Due Now</span>
          <span className={styles.statNum}>{dueCards.length}</span>
          <span className={styles.statHint}>Ready for recall rating</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Total Cards</span>
          <span className={styles.statNum}>{allCards.length}</span>
          <span className={styles.statHint}>
            {sharedCount} shared · {personalCount} personal
          </span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Personal Cards</span>
          <span className={styles.statNum}>{personalCount}</span>
          <span className={styles.statHint}>Private to your account</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Reviews Logged</span>
          <span className={styles.statNum}>{reviewsTotal}</span>
          <span className={styles.statHint}>Append-only SM-2 history</span>
        </div>
      </section>

      {loadError && (
        <div className={`${styles.notice} ${styles.noticeErr}`} role="alert">
          <span className={styles.noticeTitle}>
            Unable to load revision data
          </span>
          <p style={{ margin: "0 0 0.75rem" }}>{loadError}</p>
          <button
            type="button"
            className="action-button"
            onClick={() => void loadAllData()}
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary Tabs */}
      <div className={styles.tabBar} role="tablist" aria-label="Revision views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "due"}
          className={
            activeTab === "due"
              ? `${styles.tabButton} ${styles.tabActive}`
              : styles.tabButton
          }
          onClick={() => setActiveTab("due")}
        >
          <span>Due Queue</span>
          <span className={styles.tabCount}>{dueCards.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "all"}
          className={
            activeTab === "all"
              ? `${styles.tabButton} ${styles.tabActive}`
              : styles.tabButton
          }
          onClick={() => setActiveTab("all")}
        >
          <span>All Cards</span>
          <span className={styles.tabCount}>{allCards.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          className={
            activeTab === "history"
              ? `${styles.tabButton} ${styles.tabActive}`
              : styles.tabButton
          }
          onClick={() => setActiveTab("history")}
        >
          <span>Review History</span>
          <span className={styles.tabCount}>{reviewsTotal}</span>
        </button>
      </div>

      {/* Loading State */}
      {isLoadingData && allCards.length === 0 && !loadError ? (
        <div
          className={styles.skeletonBlock}
          aria-live="polite"
          aria-busy="true"
        >
          <div className="skeleton-line skeleton-wide" />
          <div className="skeleton-line skeleton-wide" />
          <div className="skeleton-line skeleton-narrow" />
        </div>
      ) : null}

      {/* Tab 1: Due Queue */}
      {activeTab === "due" &&
        (!isLoadingData || allCards.length > 0 || dueCards.length > 0) && (
          <div
            role="tabpanel"
            aria-label="Due Queue"
            className={styles.queueWrap}
          >
            {lastReviewFeedback && (
              <div
                className={`${styles.notice} ${styles.noticeOk}`}
                role="status"
                aria-live="polite"
              >
                <span className={styles.noticeTitle}>
                  Review saved · Quality {lastReviewFeedback.result.quality} (
                  {QUALITY_LABEL_BY_VALUE.get(
                    lastReviewFeedback.result.quality,
                  ) ?? "Rated"}
                  )
                </span>
                Next interval:{" "}
                <span className="mono">
                  {lastReviewFeedback.result.previous_interval_days}d →{" "}
                  {lastReviewFeedback.result.new_interval_days}d
                </span>{" "}
                · Ease factor{" "}
                <span className="mono">
                  {lastReviewFeedback.result.state.ease_factor.toFixed(2)}
                </span>{" "}
                · Next due{" "}
                <span className="mono">
                  {formatDueDate(lastReviewFeedback.result.state.due_at)}
                </span>
              </div>
            )}

            {reviewError && (
              <div
                className={`${styles.notice} ${styles.noticeErr}`}
                role="alert"
              >
                {reviewError}
              </div>
            )}

            {currentCard ? (
              <>
                <div className={styles.queueMetaBar}>
                  <span className={styles.queueProgress}>
                    {dueCards.length} {dueCards.length === 1 ? "card" : "cards"}{" "}
                    due now
                  </span>
                  <span className={styles.shortcutHint}>
                    {answerRevealed
                      ? "Keys: 0–5 to rate recall"
                      : "Key: Space to reveal answer"}
                  </span>
                </div>

                <article className={styles.flashcard}>
                  <header className={styles.cardHeader}>
                    <Link
                      href={`/learn/topics/${encodeURIComponent(currentCard.topic_slug)}`}
                      className={styles.cardTopicLink}
                    >
                      {currentCard.topic_title}
                    </Link>
                    <div className={styles.badgeRow}>
                      <span
                        className={
                          currentCard.is_personal
                            ? `${styles.badge} ${styles.badgePersonal}`
                            : `${styles.badge} ${styles.badgeShared}`
                        }
                      >
                        {currentCard.is_personal ? "Personal" : "Shared"}
                      </span>
                      <span className={styles.badge}>
                        {currentCard.difficulty}
                      </span>
                    </div>
                  </header>

                  <div className={styles.sm2MetaStrip}>
                    <span>
                      Reps:{" "}
                      <strong className={styles.sm2MetaValue}>
                        {currentCard.state ? currentCard.state.repetitions : 0}
                      </strong>
                    </span>
                    <span>
                      Interval:{" "}
                      <strong className={styles.sm2MetaValue}>
                        {currentCard.state
                          ? `${currentCard.state.interval_days}d`
                          : "1d (new)"}
                      </strong>
                    </span>
                    <span>
                      Ease factor:{" "}
                      <strong className={styles.sm2MetaValue}>
                        {currentCard.state
                          ? currentCard.state.ease_factor.toFixed(2)
                          : "2.50"}
                      </strong>
                    </span>
                    <span>
                      Status:{" "}
                      <strong className={styles.sm2MetaValue}>
                        {currentCard.state ? "Scheduled" : "Unreviewed"}
                      </strong>
                    </span>
                  </div>

                  <div className={styles.cardFace}>
                    <span className={styles.faceLabel}>Prompt</span>
                    <p className={styles.faceFrontText}>
                      {currentCard.front_text}
                    </p>
                  </div>

                  {answerRevealed && (
                    <div
                      className={styles.cardAnswerSection}
                      aria-live="polite"
                    >
                      <span className={styles.faceLabel}>Answer</span>
                      <p className={styles.faceBackText}>
                        {currentCard.back_text}
                      </p>
                    </div>
                  )}

                  <footer className={styles.cardFooter}>
                    {!answerRevealed ? (
                      <div className={styles.revealRow}>
                        <span className="muted-note" style={{ margin: 0 }}>
                          Recall the answer before revealing it to keep SM-2
                          intervals accurate.
                        </span>
                        <button
                          type="button"
                          className="action-button action-primary"
                          onClick={() => setAnswerRevealed(true)}
                        >
                          Show Answer
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className={styles.ratingPrompt}>
                          Rate your recall quality (0–5):
                        </p>
                        <div
                          className={styles.qualityGrid}
                          role="group"
                          aria-label="SM-2 recall quality rating"
                        >
                          {QUALITY_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              className={`${styles.qualityBtn} ${formatQualityToneClass(opt.value)}`}
                              disabled={isSubmittingReview}
                              onClick={() =>
                                void submitReview(currentCard, opt.value)
                              }
                            >
                              <span className={styles.qualityNum}>
                                {opt.value}
                              </span>
                              <span className={styles.qualityLabel}>
                                {opt.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </footer>
                </article>
              </>
            ) : (
              <div className="empty-state">
                <h2
                  className="section-title"
                  style={{ marginBottom: "0.45rem" }}
                >
                  You are caught up for now
                </h2>
                <p className="muted-note" style={{ margin: "0 0 1.25rem" }}>
                  No cards are currently due for review. Browse all cards to
                  inspect upcoming schedules or add a personal card for any
                  published topic.
                </p>
                <div className={styles.badgeRow}>
                  <button
                    type="button"
                    className="action-button"
                    onClick={() => setActiveTab("all")}
                  >
                    Browse All Cards
                  </button>
                  <button
                    type="button"
                    className="action-button action-primary"
                    onClick={() => setIsCreateOpen(true)}
                  >
                    Create Personal Card
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      {/* Tab 2: All Cards */}
      {activeTab === "all" && (
        <div role="tabpanel" aria-label="All Cards">
          <div className={styles.filterBar}>
            <div
              className={styles.filterGroup}
              role="group"
              aria-label="Filter cards by ownership"
            >
              <button
                type="button"
                className={
                  cardFilter === "all"
                    ? `${styles.filterBtn} ${styles.filterBtnActive}`
                    : styles.filterBtn
                }
                aria-pressed={cardFilter === "all"}
                onClick={() => setCardFilter("all")}
              >
                All ({allCards.length})
              </button>
              <button
                type="button"
                className={
                  cardFilter === "shared"
                    ? `${styles.filterBtn} ${styles.filterBtnActive}`
                    : styles.filterBtn
                }
                aria-pressed={cardFilter === "shared"}
                onClick={() => setCardFilter("shared")}
              >
                Shared Published ({sharedCount})
              </button>
              <button
                type="button"
                className={
                  cardFilter === "personal"
                    ? `${styles.filterBtn} ${styles.filterBtnActive}`
                    : styles.filterBtn
                }
                aria-pressed={cardFilter === "personal"}
                onClick={() => setCardFilter("personal")}
              >
                Personal ({personalCount})
              </button>
            </div>
          </div>

          {filteredCards.length === 0 ? (
            <div className="empty-state">
              <p className="muted-note" style={{ margin: 0 }}>
                {cardFilter === "personal"
                  ? "You have not created any personal cards yet."
                  : cardFilter === "shared"
                    ? "No shared published flashcards are available yet."
                    : "No revision cards available yet."}
              </p>
            </div>
          ) : (
            <ul className={styles.cardList}>
              {filteredCards.map((card) => {
                const isExpanded = expandedCardIds.has(card.id);
                return (
                  <li key={card.id} className={styles.cardListItem}>
                    <div className={styles.cardListTop}>
                      <Link
                        href={`/learn/topics/${encodeURIComponent(card.topic_slug)}`}
                        className={styles.cardTopicLink}
                      >
                        {card.topic_title}
                      </Link>
                      <div className={styles.badgeRow}>
                        <span
                          className={
                            card.is_personal
                              ? `${styles.badge} ${styles.badgePersonal}`
                              : `${styles.badge} ${styles.badgeShared}`
                          }
                        >
                          {card.is_personal ? "Personal" : "Shared"}
                        </span>
                        <span className={styles.badge}>{card.difficulty}</span>
                        <span className={styles.badge}>{card.status}</span>
                      </div>
                    </div>

                    <p className={styles.cardListFront}>{card.front_text}</p>

                    <button
                      type="button"
                      className={styles.inlineToggleBtn}
                      aria-expanded={isExpanded}
                      onClick={() => toggleCardBack(card.id)}
                    >
                      {isExpanded ? "Hide answer" : "Show answer"}
                    </button>

                    {isExpanded && (
                      <p className={styles.cardListBack}>{card.back_text}</p>
                    )}

                    <div className={styles.cardListMeta}>
                      <span>
                        Reps: {card.state ? card.state.repetitions : 0}
                      </span>
                      <span>
                        Interval:{" "}
                        {card.state
                          ? `${card.state.interval_days}d`
                          : "unreviewed"}
                      </span>
                      <span>
                        Ease:{" "}
                        {card.state
                          ? card.state.ease_factor.toFixed(2)
                          : "2.50"}
                      </span>
                      <span>
                        Due:{" "}
                        {card.state ? formatDueDate(card.state.due_at) : "Now"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Tab 3: Review History */}
      {activeTab === "history" && (
        <div role="tabpanel" aria-label="Review History">
          {reviews.length === 0 ? (
            <div className="empty-state">
              <p className="muted-note" style={{ margin: 0 }}>
                No SM-2 reviews recorded yet. Complete a card in the Due Queue
                to start building your immutable review log.
              </p>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.historyTable}>
                  <thead>
                    <tr>
                      <th scope="col">Card Front</th>
                      <th scope="col">Topic</th>
                      <th scope="col">Quality</th>
                      <th scope="col">Interval Change</th>
                      <th scope="col">Reviewed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.map((item) => (
                      <tr key={item.review_id}>
                        <td className={styles.historyFrontCell}>
                          {item.front_text}
                        </td>
                        <td>
                          <Link
                            href={`/learn/topics/${encodeURIComponent(item.topic_slug)}`}
                            className="inline-link"
                          >
                            {item.topic_title}
                          </Link>
                        </td>
                        <td>
                          <span
                            className={`${styles.badge} ${formatQualityBadgeClass(item.quality)}`}
                          >
                            {item.quality}{" "}
                            {QUALITY_LABEL_BY_VALUE.get(item.quality) ?? ""}
                          </span>
                        </td>
                        <td className={styles.monoCell}>
                          {item.previous_interval_days} →{" "}
                          {item.new_interval_days} d
                        </td>
                        <td className={styles.monoCell}>
                          {formatDateTime(item.reviewed_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted-note">
                Showing {reviews.length} of {reviewsTotal} append-only review{" "}
                {reviewsTotal === 1 ? "entry" : "entries"}.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

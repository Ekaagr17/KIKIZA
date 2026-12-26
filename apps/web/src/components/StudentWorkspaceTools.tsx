"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  ApiError,
  createRevisionCard,
  deleteTopicNote,
  fetchTopicBookmark,
  fetchTopicNote,
  reportTopicIssue,
  saveReadingPosition,
  saveTopicNote,
  setTopicBookmark,
  type IssueCategory,
} from "@/lib/api";

const ISSUE_CATEGORIES: { value: IssueCategory; label: string }[] = [
  { value: "typo", label: "Typo or formatting" },
  { value: "incorrect_explanation", label: "Incorrect explanation" },
  { value: "broken_example", label: "Broken example or code" },
  { value: "missing_content", label: "Missing content" },
  { value: "other", label: "Other" },
];

export function StudentWorkspaceTools({ topicSlug }: { topicSlug: string }) {
  const { user, csrfToken, isLoading: authLoading } = useAuth();

  const [bookmarked, setBookmarked] = useState(false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteLoaded, setNoteLoaded] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteSavedAt, setNoteSavedAt] = useState<string | null>(null);

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueCategory, setIssueCategory] = useState<IssueCategory>("typo");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueBusy, setIssueBusy] = useState(false);

  const [cardOpen, setCardOpen] = useState(false);
  const [cardFront, setCardFront] = useState("");
  const [cardBack, setCardBack] = useState("");
  const [cardBusy, setCardBusy] = useState(false);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    fetchTopicBookmark(topicSlug, { signal: controller.signal })
      .then((res) => setBookmarked(res.bookmarked))
      .catch(() => {
        // Non-blocking hydration failure; user can still retry toggle.
      });
    return () => controller.abort();
  }, [authLoading, user, topicSlug]);

  useEffect(() => {
    if (authLoading || !user || !noteOpen || noteLoaded) return;
    const controller = new AbortController();
    fetchTopicNote(topicSlug, { signal: controller.signal })
      .then((res) => {
        setNoteText(res.body_markdown);
        setNoteSavedAt(res.updated_at ?? null);
        setNoteLoaded(true);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setErrorMessage(
          err instanceof ApiError ? err.message : "Could not load saved note.",
        );
      });
    return () => controller.abort();
  }, [authLoading, user, noteOpen, noteLoaded, topicSlug]);

  async function handleToggleBookmark() {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!user || !csrfToken) {
      setErrorMessage("Sign in to bookmark topics across sessions.");
      return;
    }
    setBookmarkBusy(true);
    try {
      const next = !bookmarked;
      const res = await setTopicBookmark(topicSlug, next, csrfToken);
      setBookmarked(res.bookmarked);
      setStatusMessage(
        res.bookmarked ? "Bookmark saved." : "Bookmark removed.",
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Could not update bookmark.",
      );
    } finally {
      setBookmarkBusy(false);
    }
  }

  async function handleSaveNote(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!user || !csrfToken) {
      setErrorMessage("Sign in to save private notes.");
      return;
    }
    setNoteBusy(true);
    try {
      const res = await saveTopicNote(topicSlug, noteText, csrfToken);
      setNoteText(res.body_markdown);
      setNoteSavedAt(res.updated_at ?? null);
      setStatusMessage("Personal note saved.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Could not save note.",
      );
    } finally {
      setNoteBusy(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user || !csrfToken) return;
    let maxSent = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const maxScroll = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight,
        );
        const pct = Math.min(
          100,
          Math.round((window.scrollY / maxScroll) * 100),
        );
        if (pct >= maxSent + 15 || (pct >= 95 && maxSent < 95)) {
          maxSent = pct;
          void saveReadingPosition(topicSlug, pct, csrfToken).catch(() => {});
        }
      }, 1500);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [authLoading, user, csrfToken, topicSlug]);

  async function handleDeleteNote() {
    if (!user || !csrfToken) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setNoteBusy(true);
    try {
      await deleteTopicNote(topicSlug, csrfToken);
      setNoteText("");
      setNoteSavedAt(null);
      setStatusMessage("Personal note deleted.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Could not delete note.",
      );
    } finally {
      setNoteBusy(false);
    }
  }

  async function handleSubmitIssue(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!user || !csrfToken) {
      setErrorMessage("Sign in to report a content issue.");
      return;
    }
    if (issueDesc.trim().length < 10) {
      setErrorMessage("Please describe the issue in at least 10 characters.");
      return;
    }
    setIssueBusy(true);
    try {
      await reportTopicIssue(
        topicSlug,
        issueCategory,
        issueDesc.trim(),
        csrfToken,
      );
      setIssueDesc("");
      setIssueOpen(false);
      setStatusMessage("Content issue reported for admin review. Thank you.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Could not submit issue report.",
      );
    } finally {
      setIssueBusy(false);
    }
  }

  async function handleCreateCard(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!user || !csrfToken) {
      setErrorMessage("Sign in to create revision flashcards.");
      return;
    }
    if (!cardFront.trim() || !cardBack.trim()) {
      setErrorMessage("Enter both a prompt (front) and answer (back).");
      return;
    }
    setCardBusy(true);
    try {
      await createRevisionCard(
        {
          topic_slug: topicSlug,
          front_text: cardFront.trim(),
          back_text: cardBack.trim(),
        },
        csrfToken,
      );
      setCardFront("");
      setCardBack("");
      setCardOpen(false);
      setStatusMessage("Flashcard added to your SM-2 revision queue.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Could not create revision card.",
      );
    } finally {
      setCardBusy(false);
    }
  }

  return (
    <section
      className="workspace-tools"
      aria-label="Personal study tools"
      data-testid="student-workspace-tools"
    >
      <div className="workspace-tools-row">
        <button
          type="button"
          className={`btn-secondary${bookmarked ? " is-active" : ""}`}
          onClick={handleToggleBookmark}
          disabled={bookmarkBusy}
          aria-pressed={bookmarked}
        >
          {bookmarked ? "Bookmarked" : "Bookmark topic"}
        </button>
        <button
          type="button"
          className={`btn-secondary${noteOpen ? " is-active" : ""}`}
          onClick={() => {
            setNoteOpen((prev) => !prev);
            setIssueOpen(false);
            setCardOpen(false);
          }}
          aria-expanded={noteOpen}
        >
          Personal notes
        </button>
        <button
          type="button"
          className={`btn-secondary${cardOpen ? " is-active" : ""}`}
          onClick={() => {
            setCardOpen((prev) => !prev);
            setNoteOpen(false);
            setIssueOpen(false);
          }}
          aria-expanded={cardOpen}
        >
          Create flashcard
        </button>
        <button
          type="button"
          className={`btn-secondary${issueOpen ? " is-active" : ""}`}
          onClick={() => {
            setIssueOpen((prev) => !prev);
            setNoteOpen(false);
            setCardOpen(false);
          }}
          aria-expanded={issueOpen}
        >
          Report issue
        </button>
        {!authLoading && !user && (
          <span className="workspace-tools-hint">
            <Link href="/login">Sign in</Link> to save bookmarks, private notes,
            flashcards, and issue reports.
          </span>
        )}
      </div>

      {statusMessage && (
        <p className="workspace-tools-status" role="status">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p className="workspace-tools-error" role="alert">
          {errorMessage}
        </p>
      )}

      {noteOpen && (
        <form className="workspace-tools-panel" onSubmit={handleSaveNote}>
          <label
            htmlFor={`note-${topicSlug}`}
            className="workspace-tools-label"
          >
            Private notes (visible only to your account)
          </label>
          <textarea
            id={`note-${topicSlug}`}
            rows={4}
            maxLength={10000}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write key takeaways, doubts, or exam reminders..."
            className="workspace-tools-textarea"
          />
          <div className="workspace-tools-footer">
            <span className="mono workspace-tools-hint">
              {noteText.length} / 10000 chars
              {noteSavedAt
                ? ` · Saved ${new Date(noteSavedAt).toLocaleString()}`
                : ""}
            </span>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              {noteSavedAt && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={noteBusy || !user}
                  onClick={handleDeleteNote}
                >
                  Delete note
                </button>
              )}
              <button
                type="submit"
                className="btn-primary"
                disabled={noteBusy || !user}
              >
                {noteBusy ? "Saving..." : "Save note"}
              </button>
            </div>
          </div>
        </form>
      )}

      {cardOpen && (
        <form className="workspace-tools-panel" onSubmit={handleCreateCard}>
          <label
            htmlFor={`card-front-${topicSlug}`}
            className="workspace-tools-label"
          >
            Flashcard front (prompt)
          </label>
          <input
            id={`card-front-${topicSlug}`}
            type="text"
            maxLength={2000}
            value={cardFront}
            onChange={(e) => setCardFront(e.target.value)}
            placeholder="e.g., What invariant does Binary Search maintain?"
            className="workspace-tools-select"
          />
          <label
            htmlFor={`card-back-${topicSlug}`}
            className="workspace-tools-label"
          >
            Flashcard back (answer)
          </label>
          <textarea
            id={`card-back-${topicSlug}`}
            rows={3}
            maxLength={4000}
            value={cardBack}
            onChange={(e) => setCardBack(e.target.value)}
            placeholder="Concise answer for spaced repetition recall..."
            className="workspace-tools-textarea"
          />
          <div className="workspace-tools-footer">
            <span className="workspace-tools-hint">
              Saved directly to <Link href="/revision">/revision</Link>
            </span>
            <button
              type="submit"
              className="btn-primary"
              disabled={cardBusy || !user}
            >
              {cardBusy ? "Adding..." : "Add to revision"}
            </button>
          </div>
        </form>
      )}

      {issueOpen && (
        <form className="workspace-tools-panel" onSubmit={handleSubmitIssue}>
          <label
            htmlFor={`issue-cat-${topicSlug}`}
            className="workspace-tools-label"
          >
            Issue category
          </label>
          <select
            id={`issue-cat-${topicSlug}`}
            value={issueCategory}
            onChange={(e) => setIssueCategory(e.target.value as IssueCategory)}
            className="workspace-tools-select"
          >
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <label
            htmlFor={`issue-desc-${topicSlug}`}
            className="workspace-tools-label"
          >
            Describe what looks wrong
          </label>
          <textarea
            id={`issue-desc-${topicSlug}`}
            rows={3}
            minLength={10}
            maxLength={2000}
            value={issueDesc}
            onChange={(e) => setIssueDesc(e.target.value)}
            placeholder="Explain the typo, misleading step, or missing example (min 10 chars)..."
            className="workspace-tools-textarea"
          />
          <div className="workspace-tools-footer">
            <span className="mono workspace-tools-hint">
              {issueDesc.length} / 2000 chars
            </span>
            <button
              type="submit"
              className="btn-primary"
              disabled={issueBusy || !user}
            >
              {issueBusy ? "Submitting..." : "Submit report"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

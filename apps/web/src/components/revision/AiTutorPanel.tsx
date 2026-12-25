"use client";

import Link from "next/link";
import { FormEvent, useId, useState } from "react";
import type { TutorQuestionResponse } from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { askGroundedTutor } from "@/lib/cycle2-api";
import styles from "./revision.module.css";

interface AiTutorPanelProps {
  topicSlug: string;
  topicTitle: string;
}

interface TutorTurn {
  id: string;
  question: string;
  studentCode: string | null;
  response: TutorQuestionResponse;
  askedAt: string;
}

const MIN_QUESTION_LEN = 3;
const MAX_QUESTION_LEN = 1000;
const MAX_CODE_LEN = 8000;

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AiTutorPanel({ topicSlug, topicTitle }: AiTutorPanelProps) {
  const { user, csrfToken, isLoading } = useAuth();
  const questionId = useId();
  const codeId = useId();
  const codePanelId = useId();

  const [question, setQuestion] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [showCodeField, setShowCodeField] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Strictly in-memory: prompts and code snippets are never written to localStorage or sessionStorage.
  const [turns, setTurns] = useState<TutorTurn[]>([]);

  const trimmedQuestion = question.trim();
  const canSubmit =
    !isSubmitting &&
    trimmedQuestion.length >= MIN_QUESTION_LEN &&
    trimmedQuestion.length <= MAX_QUESTION_LEN &&
    studentCode.length <= MAX_CODE_LEN;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (trimmedQuestion.length < MIN_QUESTION_LEN) {
      setError(`Please enter at least ${MIN_QUESTION_LEN} characters.`);
      return;
    }
    if (!csrfToken) {
      setError(
        "Your session token is unavailable. Please refresh or sign in again.",
      );
      return;
    }

    const codePayload = studentCode.trim();
    setIsSubmitting(true);
    try {
      const response = await askGroundedTutor(
        {
          topic_slug: topicSlug,
          question: trimmedQuestion,
          ...(codePayload ? { student_code: codePayload } : {}),
        },
        csrfToken,
      );

      const nextTurn: TutorTurn = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        question: trimmedQuestion,
        studentCode: codePayload || null,
        response,
        askedAt: new Date().toISOString(),
      };
      setTurns((prev) => [...prev, nextTurn]);
      setQuestion("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Your session expired. Sign in again to ask the tutor.");
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Could not reach the tutor service. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleClearHistory() {
    setTurns([]);
    setError(null);
  }

  return (
    <section
      className={styles.tutorPanel}
      aria-label={`Grounded tutor for ${topicTitle}`}
    >
      <header className={styles.tutorHeader}>
        <div className={styles.tutorHeaderTop}>
          <h2 className={styles.tutorTitle}>Grounded Tutor · {topicTitle}</h2>
          <div className={styles.badgeRow}>
            <span className={`${styles.badge} ${styles.badgeOffline}`}>
              Offline Grounded Tutor · No Live LLM
            </span>
          </div>
        </div>
        <p className={styles.tutorDisclaimer}>
          Answers cite only approved published topic content and refuse missing
          curriculum facts. Generated code is never executed automatically.
        </p>
      </header>

      <div className={styles.tutorBody}>
        {isLoading ? (
          <div aria-live="polite" aria-busy="true">
            <div className="skeleton-line skeleton-wide" />
            <div className="skeleton-line skeleton-narrow" />
          </div>
        ) : !user ? (
          <div className={styles.tutorSignedOut}>
            <p className="muted-note" style={{ margin: 0 }}>
              Sign in to ask grounded questions about{" "}
              <strong>{topicTitle}</strong> and inspect verified curriculum
              citations.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent(`/learn/topics/${topicSlug}`)}`}
              className="action-button action-primary"
            >
              Sign in to use tutor
            </Link>
          </div>
        ) : (
          <>
            {turns.length > 0 && (
              <div className={styles.tutorThread} aria-live="polite">
                {turns.map((turn) => {
                  const res = turn.response;
                  return (
                    <article key={turn.id} className={styles.tutorTurn}>
                      <div className={styles.tutorQuestionBox}>
                        <span className={styles.tutorRoleLabel}>
                          You · {formatTime(turn.askedAt)}
                        </span>
                        <p className={styles.tutorPlainText}>{turn.question}</p>
                        {turn.studentCode && (
                          <pre className={styles.tutorCodePreview}>
                            <code>{turn.studentCode}</code>
                          </pre>
                        )}
                      </div>

                      <div
                        className={
                          res.refused
                            ? `${styles.tutorResponseBox} ${styles.tutorResponseRefused}`
                            : styles.tutorResponseBox
                        }
                      >
                        <div className={styles.badgeRow}>
                          <span
                            className={`${styles.badge} ${styles.badgeOffline}`}
                          >
                            {res.mode}
                          </span>
                          {res.grounded && !res.refused && (
                            <span
                              className={`${styles.badge} ${styles.badgeGrounded}`}
                            >
                              grounded
                            </span>
                          )}
                          {res.refused && (
                            <span
                              className={`${styles.badge} ${styles.badgeWarn}`}
                            >
                              refused · missing context
                            </span>
                          )}
                          {res.redacted_input_applied && (
                            <span
                              className={`${styles.badge} ${styles.badgeInfo}`}
                            >
                              PII patterns were redacted before processing
                            </span>
                          )}
                          {res.injection_detected && (
                            <span
                              className={`${styles.badge} ${styles.badgeWarn}`}
                            >
                              Instruction-override text detected and neutralized
                            </span>
                          )}
                        </div>

                        {res.refused && (
                          <div
                            className={`${styles.notice} ${styles.noticeWarn}`}
                          >
                            <span className={styles.noticeTitle}>
                              Insufficient approved curriculum context
                            </span>
                            This tutor only answers using approved published
                            blocks for{" "}
                            <span className="mono">{res.topic_slug}</span> and
                            refuses to invent missing facts.
                          </div>
                        )}

                        <p className={styles.tutorAnswerText}>{res.answer}</p>

                        {res.guiding_question && (
                          <div className={styles.socraticBox}>
                            <span className={styles.socraticLabel}>
                              Socratic Guiding Question
                            </span>
                            <p className={styles.socraticText}>
                              {res.guiding_question}
                            </p>
                          </div>
                        )}

                        {res.citations.length > 0 && (
                          <div className={styles.citationsSection}>
                            <span className={styles.tutorRoleLabel}>
                              Citations ({res.citations.length})
                            </span>
                            <ul className={styles.citationList}>
                              {res.citations.map((cit) => (
                                <li
                                  key={`${cit.block_id}-${cit.pillar}`}
                                  className={styles.citationItem}
                                >
                                  <div className={styles.citationHead}>
                                    <Link
                                      href={`/learn/topics/${encodeURIComponent(cit.topic_slug)}#${encodeURIComponent(cit.block_id)}`}
                                      className={styles.citationTitleLink}
                                    >
                                      {cit.title}
                                    </Link>
                                    <span className={styles.badge}>
                                      {cit.pillar}
                                    </span>
                                  </div>
                                  <p className={styles.citationExcerpt}>
                                    {cit.excerpt}
                                  </p>
                                  <span
                                    className="mono"
                                    style={{
                                      fontSize: "0.7rem",
                                      color: "var(--text-muted)",
                                    }}
                                  >
                                    Source block: {cit.block_id}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className={
                turns.length === 0
                  ? `${styles.tutorForm} ${styles.tutorFormFirst}`
                  : styles.tutorForm
              }
              noValidate
            >
              <div className={styles.field}>
                <label htmlFor={questionId} className={styles.label}>
                  Ask about {topicTitle}
                </label>
                <textarea
                  id={questionId}
                  className={styles.textarea}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  minLength={MIN_QUESTION_LEN}
                  maxLength={MAX_QUESTION_LEN}
                  rows={3}
                  placeholder={`e.g. Why must the input satisfy the core invariant in ${topicTitle}?`}
                  required
                />
                <div className={styles.fieldFooter}>
                  <span>Min {MIN_QUESTION_LEN} characters</span>
                  <span className="mono">
                    {question.length}/{MAX_QUESTION_LEN}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className={styles.codeToggleBtn}
                aria-expanded={showCodeField}
                aria-controls={codePanelId}
                onClick={() => setShowCodeField((prev) => !prev)}
              >
                {showCodeField ? "Hide" : "Add"} Student Code Snippet (never
                auto-executed)
              </button>

              {showCodeField && (
                <div id={codePanelId} className={styles.field}>
                  <label htmlFor={codeId} className={styles.label}>
                    Student Code Snippet (never auto-executed)
                  </label>
                  <textarea
                    id={codeId}
                    className={`${styles.textarea} ${styles.codeTextarea}`}
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    maxLength={MAX_CODE_LEN}
                    rows={5}
                    placeholder="# Paste optional code for static context only — never executed"
                    spellCheck={false}
                  />
                  <div className={styles.fieldFooter}>
                    <span>Treated as untrusted text; never executed</span>
                    <span className="mono">
                      {studentCode.length}/{MAX_CODE_LEN}
                    </span>
                  </div>
                </div>
              )}

              {error && (
                <div
                  className={`${styles.notice} ${styles.noticeErr}`}
                  role="alert"
                >
                  {error}
                </div>
              )}

              <div
                className={styles.formActions}
                style={{ justifyContent: "space-between" }}
              >
                <p className={styles.tutorPrivacyNote}>
                  Session history stays in memory only and clears on reload.
                </p>
                <div className={styles.badgeRow}>
                  {turns.length > 0 && (
                    <button
                      type="button"
                      className="action-button"
                      onClick={handleClearHistory}
                      disabled={isSubmitting}
                    >
                      Clear thread
                    </button>
                  )}
                  <button
                    type="submit"
                    className="action-button action-primary"
                    disabled={!canSubmit}
                  >
                    {isSubmitting ? "Checking curriculum..." : "Ask Tutor"}
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </section>
  );
}

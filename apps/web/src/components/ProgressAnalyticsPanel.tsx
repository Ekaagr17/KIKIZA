"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  fetchBookmarks,
  fetchStudentAnalytics,
  searchMyNotes,
  type BookmarkEntry,
  type NoteSearchEntry,
  type StudentAnalyticsData,
} from "@/lib/api";

export function ProgressAnalyticsPanel() {
  const { user, isLoading: authLoading } = useAuth();
  const [analytics, setAnalytics] = useState<StudentAnalyticsData | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([]);
  const [notes, setNotes] = useState<NoteSearchEntry[]>([]);
  const [noteQuery, setNoteQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    Promise.all([
      fetchStudentAnalytics({ signal: controller.signal }),
      fetchBookmarks({ signal: controller.signal }),
      searchMyNotes("", { signal: controller.signal }),
    ])
      .then(([a, b, n]) => {
        setAnalytics(a);
        setBookmarks(b.items);
        setNotes(n.items);
        setError(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("Could not load learning analytics right now.");
        }
      });
    return () => controller.abort();
  }, [authLoading, user]);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchMyNotes(noteQuery, { signal: controller.signal })
        .then((res) => setNotes(res.items))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [authLoading, user, noteQuery]);

  if (authLoading || !user) return null;
  if (error) {
    return (
      <section className="section-block" role="alert">
        <p className="muted-note">{error}</p>
      </section>
    );
  }
  if (!analytics) return null;

  return (
    <section
      className="section-block"
      aria-labelledby="v6-analytics-heading"
      style={{ marginTop: "2rem", display: "grid", gap: "1.5rem" }}
    >
      <div>
        <p className="eyebrow">Real Persisted Analytics</p>
        <h2 id="v6-analytics-heading" className="section-title">
          Curriculum progress, recommendations &amp; workspace
        </h2>
      </div>

      {/* Recommendations / Quick Actions */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "0.9rem",
        }}
      >
        <div className="panel-card" style={{ padding: "1rem" }}>
          <div className="eyebrow">Viewed vs Completed</div>
          <div
            className="mono"
            style={{ fontSize: "1.25rem", marginTop: "0.25rem" }}
          >
            {analytics.viewed_topics} viewed / {analytics.completed_topics} done
          </div>
          <div className="muted-note">of {analytics.total_topics} lessons</div>
        </div>
        <div className="panel-card" style={{ padding: "1rem" }}>
          <div className="eyebrow">Due Flashcards</div>
          <div
            className="mono"
            style={{ fontSize: "1.25rem", marginTop: "0.25rem" }}
          >
            {analytics.due_flashcards} due
          </div>
          <Link href="/revision" className="muted-note">
            {analytics.total_reviews} reviews completed →
          </Link>
        </div>
        <div className="panel-card" style={{ padding: "1rem" }}>
          <div className="eyebrow">Assessments</div>
          <div
            className="mono"
            style={{ fontSize: "1.25rem", marginTop: "0.25rem" }}
          >
            {analytics.completed_assessments} submitted
          </div>
          <Link href="/assessments" className="muted-note">
            {analytics.unfinished_assessments} in progress →
          </Link>
        </div>
        <div className="panel-card" style={{ padding: "1rem" }}>
          <div className="eyebrow">Question Accuracy</div>
          <div
            className="mono"
            style={{ fontSize: "1.25rem", marginTop: "0.25rem" }}
          >
            {analytics.accuracy_pct === null
              ? "—"
              : `${analytics.accuracy_pct}%`}
          </div>
          <Link href="/practice" className="muted-note">
            {analytics.correct_attempts} / {analytics.total_attempts} attempts →
          </Link>
        </div>
      </div>

      {/* Semester Completion */}
      {analytics.semesters.length > 0 && (
        <div className="panel-card" style={{ padding: "1.25rem" }}>
          <h3 className="section-title" style={{ marginBottom: "0.75rem" }}>
            Semester completion
          </h3>
          <div style={{ display: "grid", gap: "0.55rem" }}>
            {analytics.semesters.map((s) => {
              const pct =
                s.total_topics > 0
                  ? Math.round((s.completed_topics / s.total_topics) * 100)
                  : 0;
              return (
                <div
                  key={s.semester_number}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "92px 1fr 78px",
                    gap: "0.75rem",
                    alignItems: "center",
                  }}
                >
                  <span className="mono">Sem {s.semester_number}</span>
                  <div
                    role="progressbar"
                    aria-label={`Semester ${s.semester_number} completion`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    style={{
                      height: "8px",
                      background: "rgba(255,255,255,0.08)",
                      borderRadius: "4px",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        background: "var(--accent, #5eead4)",
                      }}
                    />
                  </div>
                  <span
                    className="mono muted-note"
                    style={{ textAlign: "right" }}
                  >
                    {s.completed_topics}/{s.total_topics} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recently Opened Lessons & Weak Topics */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "1rem",
        }}
      >
        <div className="panel-card" style={{ padding: "1.25rem" }}>
          <h3 className="section-title" style={{ marginBottom: "0.6rem" }}>
            Continue learning
          </h3>
          {analytics.recent_lessons.length === 0 ? (
            <p className="muted-note">
              No lessons opened yet.{" "}
              <Link href="/learn">Start exploring Semesters 1–8 →</Link>
            </p>
          ) : (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                display: "grid",
                gap: "0.5rem",
              }}
            >
              {analytics.recent_lessons.map((l) => (
                <li
                  key={l.topic_slug}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                  }}
                >
                  <Link href={`/learn/topics/${l.topic_slug}`}>
                    {l.topic_title}
                  </Link>
                  <span className="mono muted-note">
                    {l.status === "completed" ? "done" : `${l.scroll_pct}%`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel-card" style={{ padding: "1.25rem" }}>
          <h3 className="section-title" style={{ marginBottom: "0.6rem" }}>
            Weak topics to revisit (&lt;70%)
          </h3>
          {analytics.weak_topics.length === 0 ? (
            <p className="muted-note">
              No weak topics flagged yet — keep practising to surface areas
              needing review.
            </p>
          ) : (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                display: "grid",
                gap: "0.5rem",
              }}
            >
              {analytics.weak_topics.map((w) => (
                <li
                  key={w.topic_slug}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                  }}
                >
                  <Link href={`/learn/topics/${w.topic_slug}`}>
                    {w.topic_title}
                  </Link>
                  <span className="mono muted-note">
                    {w.accuracy_pct}% ({w.attempts})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Bookmarks & Searchable Private Notes */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "1rem",
        }}
      >
        <div className="panel-card" style={{ padding: "1.25rem" }}>
          <h3 className="section-title" style={{ marginBottom: "0.6rem" }}>
            Saved bookmarks ({bookmarks.length})
          </h3>
          {bookmarks.length === 0 ? (
            <p className="muted-note">
              Bookmark lessons while studying to keep them handy here.
            </p>
          ) : (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                display: "grid",
                gap: "0.45rem",
              }}
            >
              {bookmarks.map((bm) => (
                <li
                  key={bm.topic_slug}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                  }}
                >
                  <Link href={`/learn/topics/${bm.topic_slug}`}>
                    {bm.topic_title}
                  </Link>
                  <span className="mono muted-note">
                    Sem {bm.semester_number}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel-card" style={{ padding: "1.25rem" }}>
          <h3 className="section-title" style={{ marginBottom: "0.6rem" }}>
            My private notes ({notes.length})
          </h3>
          <input
            type="search"
            value={noteQuery}
            onChange={(e) => setNoteQuery(e.target.value)}
            placeholder="Search your notes..."
            aria-label="Search private notes"
            className="workspace-tools-select"
            style={{ width: "100%", marginBottom: "0.6rem" }}
          />
          {notes.length === 0 ? (
            <p className="muted-note">No matching notes saved.</p>
          ) : (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                display: "grid",
                gap: "0.55rem",
              }}
            >
              {notes.slice(0, 6).map((n) => (
                <li key={n.topic_slug}>
                  <Link href={`/learn/topics/${n.topic_slug}`}>
                    <strong>{n.topic_title}</strong>
                  </Link>
                  <p className="muted-note" style={{ margin: "0.15rem 0 0" }}>
                    {n.body_markdown.slice(0, 120)}
                    {n.body_markdown.length > 120 ? "…" : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

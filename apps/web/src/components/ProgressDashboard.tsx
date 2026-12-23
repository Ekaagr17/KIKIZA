import Link from "next/link";
import type {
  AttemptHistoryResponse,
  StudentProgressSummaryResponse,
  UserSummary,
} from "@praxis/contracts";

interface ProgressDashboardProps {
  user: UserSummary;
  summary: StudentProgressSummaryResponse;
  attempts: AttemptHistoryResponse;
}

export function ProgressDashboard({
  user,
  summary,
  attempts,
}: ProgressDashboardProps) {
  const accuracy =
    summary.total_attempts > 0
      ? Math.round((summary.correct_attempts / summary.total_attempts) * 100)
      : null;

  return (
    <div className="progress-container">
      <section className="page-intro">
        <p className="eyebrow">Student Progress · Saved to Account</p>
        <h1 className="page-title">
          {user.display_name}&rsquo;s learning record
        </h1>
        <p className="hero-copy">
          Your topic completion and graded practice attempts are persisted to
          PostgreSQL under your account. Browser-local demo checkboxes remain
          separate.
        </p>
      </section>

      <section className="stats-strip" aria-label="Progress summary">
        <div className="stat-item">
          <span className="viz-metric-label">Completed Topics</span>
          <span className="stat-value mono">
            {summary.completed_topics} / {summary.total_approved_topics}
          </span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">In Progress</span>
          <span className="stat-value mono">{summary.in_progress_topics}</span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Practice Attempts</span>
          <span className="stat-value mono">{summary.total_attempts}</span>
        </div>
        <div className="stat-item">
          <span className="viz-metric-label">Accuracy</span>
          <span className="stat-value mono">
            {accuracy === null ? "—" : `${accuracy}%`}
          </span>
        </div>
      </section>

      <section className="progress-section" aria-labelledby="topics-heading">
        <div className="section-heading-row">
          <h2 id="topics-heading" className="section-title">
            Tracked Topics
          </h2>
          <Link href="/learn" className="action-button">
            Browse Semesters →
          </Link>
        </div>

        {summary.items.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              No saved topic progress yet. Open{" "}
              <Link href="/learn/topics/binary-search" className="inline-link">
                Binary Search
              </Link>{" "}
              to start recording completions and practice attempts.
            </p>
          </div>
        ) : (
          <ul className="progress-list">
            {summary.items.map((item) => (
              <li key={item.topic_id} className="progress-row">
                <div>
                  <p className="eyebrow">
                    Semester {item.semester_number} · {item.subject_title}
                  </p>
                  <Link
                    href={`/learn/topics/${item.topic_slug}`}
                    className="topic-link"
                  >
                    {item.topic_title} →
                  </Link>
                </div>
                <span className={`status-tag status-tag-${item.status}`}>
                  {item.status.replace("_", " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="progress-section" aria-labelledby="attempts-heading">
        <h2 id="attempts-heading" className="section-title">
          Recent Practice Attempts
        </h2>

        {attempts.items.length === 0 ? (
          <div className="empty-state">
            <p className="muted-note">
              Submit a question in the Practice tab of any topic to see graded
              history here.
            </p>
          </div>
        ) : (
          <table className="comparison-table">
            <thead>
              <tr>
                <th scope="col">Topic</th>
                <th scope="col">Question</th>
                <th scope="col">Result</th>
                <th scope="col">Submitted</th>
              </tr>
            </thead>
            <tbody>
              {attempts.items.map((attempt) => (
                <tr key={attempt.attempt_id}>
                  <td>
                    <Link
                      href={`/learn/topics/${attempt.topic_slug}`}
                      className="inline-link"
                    >
                      {attempt.topic_title}
                    </Link>
                  </td>
                  <td>{attempt.question_prompt}</td>
                  <td className="mono">
                    {attempt.is_correct ? "correct" : "incorrect"}
                  </td>
                  <td className="mono">
                    {new Date(attempt.submitted_at).toLocaleString("en-US", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

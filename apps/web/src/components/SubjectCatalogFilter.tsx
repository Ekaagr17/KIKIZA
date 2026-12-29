"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SemesterSummary, SubjectSummary } from "@praxis/contracts";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";

const KIND_FILTERS = [
  { value: "all", label: "All" },
  { value: "core", label: "Core" },
  { value: "lab", label: "Lab" },
  { value: "elective", label: "Elective" },
];

export function SubjectCatalogFilter({
  semesters,
  subjectsBySemester,
  completedBySubject,
  showProgress,
}: {
  semesters: SemesterSummary[];
  subjectsBySemester: Record<string, SubjectSummary[]>;
  completedBySubject: Record<string, number>;
  showProgress: boolean;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return semesters.map((sem) => {
      const base = subjectsBySemester[sem.id] ?? [];
      const items = base.filter((subj) => {
        if (kind !== "all" && subj.subject_kind !== kind) return false;
        if (!q) return true;
        return (
          subj.code.toLowerCase().includes(q) ||
          subj.title.toLowerCase().includes(q)
        );
      });
      return { sem, items, totalInSem: base.length };
    });
  }, [semesters, subjectsBySemester, query, kind]);

  const isFiltering = query.trim().length > 0 || kind !== "all";
  const matchedCount = filtered.reduce((acc, g) => acc + g.items.length, 0);

  return (
    <>
      <div
        className="catalog-filter-bar"
        role="search"
        aria-label="Filter subjects"
      >
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search course code or subject..."
          aria-label="Search subjects"
          className="workspace-tools-select catalog-search-input"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label="Filter by subject kind"
          className="workspace-tools-select catalog-kind-select"
        >
          {KIND_FILTERS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {isFiltering && (
          <span className="mono workspace-tools-hint" role="status">
            {matchedCount} match{matchedCount === 1 ? "" : "es"}
          </span>
        )}
      </div>

      <nav className="semester-jump-bar" aria-label="Jump to semester">
        {semesters.map((sem) => (
          <a
            key={sem.id}
            href={`#semester-${sem.semester_number}`}
            className="semester-jump-link mono"
          >
            Sem {sem.semester_number}
          </a>
        ))}
      </nav>

      <ol className="semester-list">
        {filtered.map(({ sem, items, totalInSem }) => {
          const hasContent = items.length > 0;
          if (isFiltering && !hasContent) return null;
          return (
            <li
              key={sem.id}
              id={`semester-${sem.semester_number}`}
              className={
                totalInSem > 0 ? "semester-row semester-active" : "semester-row"
              }
            >
              <span className="semester-num mono">
                {String(sem.semester_number).padStart(2, "0")}
              </span>
              <div className="semester-body">
                <div className="semester-heading-line">
                  <h2 className="semester-title">{sem.title}</h2>
                </div>
                {hasContent && (
                  <ul className="subject-inline-list subject-bento-grid">
                    {items.map((subj) => {
                      const doneCount = completedBySubject[subj.slug] ?? 0;
                      const subjPct =
                        subj.topic_count > 0
                          ? Math.min(
                              100,
                              Math.round((doneCount / subj.topic_count) * 100),
                            )
                          : 0;
                      return (
                        <li key={subj.slug} className="subject-inline-item">
                          <SpotlightCard className="subject-spotlight">
                            <Link
                              href={`/learn/subjects/${subj.slug}`}
                              className="subject-card-link"
                            >
                              <span className="mono subject-code-pill">
                                {subj.code}
                              </span>
                              <span className="subject-link">{subj.title}</span>
                              <span className="subject-counts">
                                {subj.topic_count}{" "}
                                {subj.topic_count === 1 ? "topic" : "topics"}
                              </span>
                              {showProgress && doneCount > 0 && (
                                <div
                                  className="catalog-progress-track catalog-progress-track-full"
                                  aria-label={`${doneCount} of ${subj.topic_count} topics completed`}
                                >
                                  <div
                                    className="catalog-progress-fill"
                                    style={{ width: `${subjPct}%` }}
                                  />
                                </div>
                              )}
                            </Link>
                          </SpotlightCard>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {isFiltering && matchedCount === 0 && (
        <div className="status-body">
          <p className="muted-note">
            No subjects matched your filter. Clear the search or choose
            &ldquo;All&rdquo;.
          </p>
        </div>
      )}
    </>
  );
}

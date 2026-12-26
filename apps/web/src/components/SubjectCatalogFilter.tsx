"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SemesterSummary, SubjectSummary } from "@praxis/contracts";
import { SUBJECT_KIND_LABELS } from "@/lib/curriculum-archetypes";

const KIND_FILTERS = [
  { value: "all", label: "All kinds" },
  { value: "core", label: "Core" },
  { value: "lab", label: "Lab" },
  { value: "elective", label: "Elective" },
  { value: "project", label: "Project" },
  { value: "seminar", label: "Seminar" },
  { value: "mandatory_non_credit", label: "Non-credit" },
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
          subj.title.toLowerCase().includes(q) ||
          (subj.summary ?? "").toLowerCase().includes(q)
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
          placeholder="Search subject code, title, or topic..."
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
                  <span className="track-state">
                    {totalInSem > 0
                      ? `${items.length} ${items.length === 1 ? "Subject" : "Subjects"}`
                      : "Planned"}
                  </span>
                </div>
                {sem.summary && <p className="track-desc">{sem.summary}</p>}
                {hasContent && (
                  <ul className="subject-inline-list">
                    {items.map((subj) => {
                      const doneCount = completedBySubject[subj.slug] ?? 0;
                      const kindLabel =
                        SUBJECT_KIND_LABELS[subj.subject_kind] ??
                        subj.subject_kind;
                      return (
                        <li key={subj.slug} className="subject-inline-item">
                          <div>
                            <div className="subject-meta-line">
                              <span className="mono subject-code">
                                {subj.code}
                              </span>
                              <span className="meta-pill meta-pill-kind">
                                {kindLabel}
                              </span>
                              {subj.is_demo && (
                                <span className="meta-pill meta-pill-demo">
                                  Demo
                                </span>
                              )}
                            </div>
                            <Link
                              href={`/learn/subjects/${subj.slug}`}
                              className="subject-link"
                            >
                              {subj.title} →
                            </Link>
                            {subj.summary && (
                              <p className="track-desc">{subj.summary}</p>
                            )}
                          </div>
                          <div className="subject-stats-col">
                            <span className="mono subject-counts">
                              {subj.unit_count}{" "}
                              {subj.unit_count === 1 ? "unit" : "units"} ·{" "}
                              {subj.topic_count}{" "}
                              {subj.topic_count === 1 ? "topic" : "topics"}
                            </span>
                            {showProgress && doneCount > 0 && (
                              <span className="progress-chip mono">
                                {doneCount} done
                              </span>
                            )}
                          </div>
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
            No subjects matched your filter. Try clearing the search query or
            selecting &ldquo;All kinds&rdquo;.
          </p>
        </div>
      )}
    </>
  );
}

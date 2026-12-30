"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  SemesterSummary,
  SpecializationSummary,
  SubjectSummary,
} from "@kikiza/contracts";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import {
  ComicIndexTag,
  ElementalTypePill,
  HudMeterBar,
  resolveSubjectType,
} from "@/components/pokedex/PokedexPrimitives";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";

export const SPECIALIZATION_STORAGE_KEY = "kikiza.selectedSpecialization";

const KIND_FILTERS = [
  { value: "all", label: "All" },
  { value: "core", label: "Core" },
  { value: "lab", label: "Lab" },
  { value: "elective", label: "Elective" },
];

function getDefaultSpecializationSlug(
  specializations: SpecializationSummary[],
): string {
  const firstWithContent = specializations.find((s) => s.subject_count > 0);
  return firstWithContent?.slug ?? specializations[0]?.slug ?? "";
}

function SubjectCardGrid({
  items,
  completedBySubject,
  showProgress,
}: {
  items: SubjectSummary[];
  completedBySubject: Record<string, number>;
  showProgress: boolean;
}) {
  return (
    <ul className="subject-inline-list subject-bento-grid">
      {items.map((subj) => {
        const doneCount = completedBySubject[subj.slug] ?? 0;
        const subjPct =
          subj.topic_count > 0
            ? Math.min(100, Math.round((doneCount / subj.topic_count) * 100))
            : 0;
        return (
          <li key={subj.slug} className="subject-inline-item">
            <SpotlightCard className="subject-spotlight">
              <Link
                href={`/learn/subjects/${subj.slug}`}
                className="subject-card-link"
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <span className="mono subject-code-pill">{subj.code}</span>
                  <ElementalTypePill
                    type={resolveSubjectType(subj.code, subj.title)}
                  />
                </div>
                <span className="subject-link">{subj.title}</span>
                <span className="subject-counts" data-num="true">
                  {subj.topic_count}{" "}
                  {subj.topic_count === 1 ? "topic" : "topics"}
                </span>
                {showProgress && doneCount > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                      marginTop: "auto",
                    }}
                  >
                    <HudMeterBar
                      pct={subjPct}
                      label={`${doneCount} of ${subj.topic_count} topics completed`}
                    />
                    <span
                      className="mono"
                      data-num="true"
                      style={{ fontSize: "11px", color: "var(--text-muted)" }}
                    >
                      {doneCount} / {subj.topic_count}
                    </span>
                  </div>
                )}
              </Link>
            </SpotlightCard>
          </li>
        );
      })}
    </ul>
  );
}

export function SubjectCatalogFilter({
  semesters,
  specializations = [],
  subjectsBySemester,
  completedBySubject,
  showProgress,
}: {
  semesters: SemesterSummary[];
  specializations?: SpecializationSummary[];
  subjectsBySemester: Record<string, SubjectSummary[]>;
  completedBySubject: Record<string, number>;
  showProgress: boolean;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [selectedSem, setSelectedSem] = useState<"all" | number>("all");
  const [selectedSpec, setSelectedSpec] = useState<string>(() =>
    getDefaultSpecializationSlug(specializations),
  );

  // Restore saved specialization from localStorage post-hydration (SSR & React Compiler safe).
  useEffect(() => {
    if (specializations.length === 0) return;
    let saved = "";
    try {
      saved = window.localStorage.getItem(SPECIALIZATION_STORAGE_KEY) ?? "";
    } catch {
      return;
    }
    if (saved && specializations.some((s) => s.slug === saved)) {
      queueMicrotask(() => setSelectedSpec(saved));
    }
  }, [specializations]);

  const handleSelectSpec = (slug: string) => {
    setSelectedSpec(slug);
    try {
      window.localStorage.setItem(SPECIALIZATION_STORAGE_KEY, slug);
    } catch {
      // Ignore storage quota/privacy failures.
    }
  };

  const activeSpecObj = useMemo(
    () => specializations.find((s) => s.slug === selectedSpec) ?? null,
    [specializations, selectedSpec],
  );

  const showSpecSelector =
    specializations.length > 0 && (selectedSem === "all" || selectedSem >= 3);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return semesters
      .filter(
        (sem) => selectedSem === "all" || sem.semester_number === selectedSem,
      )
      .map((sem) => {
        const base = subjectsBySemester[sem.id] ?? [];
        const matchesSearchAndKind = (subj: SubjectSummary) => {
          if (kind !== "all" && subj.subject_kind !== kind) return false;
          if (!q) return true;
          return (
            subj.code.toLowerCase().includes(q) ||
            subj.title.toLowerCase().includes(q)
          );
        };

        const isSpecSemester =
          sem.semester_number >= 3 &&
          specializations.length > 0 &&
          selectedSpec;
        if (!isSpecSemester) {
          const coreItems = base.filter(matchesSearchAndKind);
          return {
            sem,
            coreItems,
            specItems: [] as SubjectSummary[],
            isSpecSemester: false,
            totalInSem: base.length,
          };
        }

        const coreItems = base.filter(
          (subj) =>
            subj.subject_track_type !== "specialization" &&
            matchesSearchAndKind(subj),
        );
        const specItems = base.filter(
          (subj) =>
            subj.subject_track_type === "specialization" &&
            (subj.specialization_slugs ?? []).includes(selectedSpec) &&
            matchesSearchAndKind(subj),
        );
        return {
          sem,
          coreItems,
          specItems,
          isSpecSemester: true,
          totalInSem: base.length,
        };
      });
  }, [
    semesters,
    subjectsBySemester,
    query,
    kind,
    selectedSem,
    selectedSpec,
    specializations.length,
  ]);

  const isFiltering = query.trim().length > 0 || kind !== "all";
  const matchedCount = filtered.reduce(
    (acc, g) => acc + g.coreItems.length + g.specItems.length,
    0,
  );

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
        <SegmentedControl
          value={kind}
          onChange={setKind}
          label="Filter by subject kind"
          size="md"
        >
          {KIND_FILTERS.map((opt) => (
            <SegmentedControlItem
              key={opt.value}
              value={opt.value}
              label={opt.label}
            />
          ))}
        </SegmentedControl>
        {isFiltering && (
          <span className="mono workspace-tools-hint" role="status">
            {matchedCount} match{matchedCount === 1 ? "" : "es"}
          </span>
        )}
      </div>

      <nav className="semester-jump-bar" aria-label="Jump to semester">
        <button
          type="button"
          aria-pressed={selectedSem === "all"}
          onClick={() => setSelectedSem("all")}
          className={
            selectedSem === "all"
              ? "semester-jump-link semester-jump-active mono"
              : "semester-jump-link mono"
          }
        >
          All
        </button>
        {semesters.map((sem) => {
          const active = selectedSem === sem.semester_number;
          return (
            <button
              key={sem.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedSem(sem.semester_number)}
              className={
                active
                  ? "semester-jump-link semester-jump-active mono"
                  : "semester-jump-link mono"
              }
            >
              Sem {sem.semester_number}
            </button>
          );
        })}
      </nav>

      {showSpecSelector && (
        <div
          className="spec-selector-row"
          role="group"
          aria-label="Select specialization track"
          data-testid="learn-specialization-bar"
        >
          <span className="spec-selector-label">Specialization</span>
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

      <ol className="semester-list">
        {filtered.map(
          ({ sem, coreItems, specItems, isSpecSemester, totalInSem }) => {
            const hasContent = coreItems.length > 0 || specItems.length > 0;
            if (isFiltering && !hasContent) return null;
            return (
              <li
                key={sem.id}
                id={`semester-${sem.semester_number}`}
                className={
                  totalInSem > 0
                    ? "semester-row semester-active"
                    : "semester-row"
                }
              >
                <span className="semester-num">
                  <ComicIndexTag
                    value={sem.semester_number}
                    tone={totalInSem > 0 ? "volt" : "cyan"}
                  />
                </span>
                <div className="semester-body">
                  <div className="semester-heading-line">
                    <h2 className="semester-title">{sem.title}</h2>
                  </div>

                  {isSpecSemester ? (
                    <div className="spec-sections-stack">
                      {coreItems.length > 0 && (
                        <div className="spec-section-block">
                          <h3 className="spec-section-heading mono">
                            Core Subjects
                          </h3>
                          <SubjectCardGrid
                            items={coreItems}
                            completedBySubject={completedBySubject}
                            showProgress={showProgress}
                          />
                        </div>
                      )}

                      {activeSpecObj &&
                        (specItems.length > 0 ||
                          (sem.semester_number <= 7 && !isFiltering)) && (
                          <div className="spec-section-block">
                            <h3 className="spec-section-heading spec-section-heading-accent mono">
                              {activeSpecObj.short_name} Subjects
                            </h3>
                            {specItems.length > 0 ? (
                              <SubjectCardGrid
                                items={specItems}
                                completedBySubject={completedBySubject}
                                showProgress={showProgress}
                              />
                            ) : (
                              <p className="spec-coming-soon">
                                {activeSpecObj.name} track modules for Semester{" "}
                                {sem.semester_number} are scheduled for the next
                                curriculum wave.
                              </p>
                            )}
                          </div>
                        )}
                    </div>
                  ) : (
                    hasContent && (
                      <SubjectCardGrid
                        items={coreItems}
                        completedBySubject={completedBySubject}
                        showProgress={showProgress}
                      />
                    )
                  )}
                </div>
              </li>
            );
          },
        )}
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

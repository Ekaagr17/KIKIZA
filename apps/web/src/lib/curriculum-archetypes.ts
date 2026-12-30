/**
 * Archetype metadata and tab resolution rules matching the backend curriculum pack spec.
 * Pure module decoupled from React so tab visibility and labels are unit-testable.
 */

export type TopicArchetype =
  | "concept_theory"
  | "algorithm_code"
  | "math_derivation"
  | "systems_hardware"
  | "lab_practical"
  | "elective_survey";

export type SubjectKind =
  "core" | "lab" | "elective" | "project" | "seminar" | "mandatory_non_credit";

export type WorkspaceTabId =
  | "learn"
  | "visualize"
  | "experiment"
  | "kikiza_live"
  | "practice"
  | "assess"
  | "revise";

export const ARCHETYPE_LABELS: Record<TopicArchetype, string> = {
  concept_theory: "Concept & Theory",
  algorithm_code: "Algorithm & Code",
  math_derivation: "Math & Derivation",
  systems_hardware: "Systems & Hardware",
  lab_practical: "Lab Practical",
  elective_survey: "Elective Survey",
};

export const SUBJECT_KIND_LABELS: Record<SubjectKind, string> = {
  core: "Core",
  lab: "Lab",
  elective: "Elective",
  project: "Project",
  seminar: "Seminar",
  mandatory_non_credit: "Non-Credit",
};

const ARCHETYPE_TAB_ORDER: Record<TopicArchetype, readonly WorkspaceTabId[]> = {
  algorithm_code: [
    "learn",
    "visualize",
    "experiment",
    "kikiza_live",
    "practice",
    "assess",
    "revise",
  ],
  concept_theory: [
    "learn",
    "visualize",
    "experiment",
    "kikiza_live",
    "practice",
    "assess",
    "revise",
  ],
  math_derivation: [
    "learn",
    "visualize",
    "experiment",
    "kikiza_live",
    "practice",
    "assess",
    "revise",
  ],
  systems_hardware: [
    "learn",
    "visualize",
    "experiment",
    "kikiza_live",
    "practice",
    "assess",
    "revise",
  ],
  lab_practical: [
    "learn",
    "visualize",
    "kikiza_live",
    "experiment",
    "practice",
    "assess",
    "revise",
  ],
  elective_survey: ["learn", "visualize", "practice", "assess", "revise"],
};

const TAB_LABELS: Record<WorkspaceTabId, string> = {
  learn: "Learn",
  visualize: "Visualize",
  experiment: "Experiment",
  kikiza_live: "KIKIZA LIVE",
  practice: "Practice",
  assess: "Assess",
  revise: "Revise",
};

export interface ResolvedWorkspaceTab {
  id: WorkspaceTabId;
  label: string;
  count?: number;
  planned?: boolean;
}

export interface TabAvailabilityInput {
  archetype: TopicArchetype;
  learnCount: number;
  hasVisualize: boolean;
  hasExperiment: boolean;
  hasKikizaLive: boolean;
  questionCount: number;
  hasAssess: boolean;
  reviseCount: number;
}

/**
 * Resolve visible learning tabs tailored to the topic archetype without forcing every
 * subject into the exact same rigid template.
 *
 * - KIKIZA LIVE appears as a clearly labelled planned slot ONLY on code/lab archetypes
 *   until Phase 4A/4B execution workers land.
 * - Visualize, Experiment, Assess, and Revise appear when content exists (always keeping
 *   Learn visible).
 */
export function resolveWorkspaceTabs(
  input: TabAvailabilityInput,
): ResolvedWorkspaceTab[] {
  const order =
    ARCHETYPE_TAB_ORDER[input.archetype] ?? ARCHETYPE_TAB_ORDER.concept_theory;
  const tabs: ResolvedWorkspaceTab[] = [];

  for (const id of order) {
    if (id === "learn") {
      tabs.push({ id, label: TAB_LABELS[id], count: input.learnCount });
    } else if (id === "visualize" && input.hasVisualize) {
      tabs.push({ id, label: TAB_LABELS[id] });
    } else if (id === "experiment" && input.hasExperiment) {
      tabs.push({ id, label: TAB_LABELS[id] });
    } else if (id === "kikiza_live") {
      if (
        input.hasKikizaLive ||
        input.archetype === "algorithm_code" ||
        input.archetype === "lab_practical"
      ) {
        tabs.push({ id, label: TAB_LABELS[id] });
      }
    } else if (id === "practice" && input.questionCount > 0) {
      tabs.push({ id, label: TAB_LABELS[id], count: input.questionCount });
    } else if (id === "assess" && input.hasAssess) {
      tabs.push({ id, label: TAB_LABELS[id] });
    } else if (id === "revise" && input.reviseCount > 0) {
      tabs.push({ id, label: TAB_LABELS[id], count: input.reviseCount });
    }
  }

  return tabs;
}

const VISUAL_LAB_LANGUAGE_BY_CODE: Record<string, "python" | "c" | "java"> = {
  cseg1041: "c",
  cseg1021: "python",
  cseg1043: "python",
  cseg1044: "java",
  cseg3053: "python",
  cseg2060: "c",
  cseg2080: "c",
  cseg2072: "python",
  cseg3040: "c",
  cseg3056: "python",
  csds4004p: "python",
};

/**
 * Resolve the pre-selected KIKIZA LIVE language for programming, systems,
 * algorithms, and numerical subjects (or null if the subject has no auto-lab).
 */
export function resolveVisualLabLanguage(
  topicSlug: string,
  subjectSlug?: string,
): "python" | "c" | "java" | null {
  const topicPrefix = topicSlug.split("-")[0]?.toLowerCase() ?? "";
  if (VISUAL_LAB_LANGUAGE_BY_CODE[topicPrefix]) {
    return VISUAL_LAB_LANGUAGE_BY_CODE[topicPrefix]!;
  }
  const subjPrefix = (subjectSlug ?? "").split("-")[0]?.toLowerCase() ?? "";
  return VISUAL_LAB_LANGUAGE_BY_CODE[subjPrefix] ?? null;
}

export function chooseDefaultTab(
  topicSlug: string,
  tabs: readonly ResolvedWorkspaceTab[],
): WorkspaceTabId {
  // Keep Binary Search opening directly on its interactive visualizer centrepiece.
  if (topicSlug === "binary-search" && tabs.some((t) => t.id === "visualize")) {
    return "visualize";
  }
  return tabs[0]?.id ?? "learn";
}

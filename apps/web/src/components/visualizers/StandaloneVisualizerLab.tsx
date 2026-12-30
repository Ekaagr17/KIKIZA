"use client";

import { useState } from "react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import {
  CpuPipelineFigure,
  CuratedHairline,
  MemoryBridgeFigure,
  TreeMergeFigure,
  type CuratedHairlineKind,
} from "@/components/hairline/KikizaHairlineFigures";
import {
  PokedexLensStrip,
  PokedexScreenBezel,
} from "@/components/pokedex/PokedexPrimitives";
import { VisualizerRegistry } from "@/components/visualizers/VisualizerRegistry";
import {
  SIMULATOR_CATALOG,
  type SimulatorId,
} from "@/lib/simulations/registry";
import { VISUALIZER_SUBJECT_INDEX } from "@/lib/simulations/subject-catalog-index";
import styles from "./ConceptVisualizers.module.css";

interface DomainCategory {
  id: string;
  label: string;
  simulators: SimulatorId[];
}

const DOMAIN_CATEGORIES: readonly DomainCategory[] = [
  {
    id: "arrays",
    label: "Arrays & Pointers",
    simulators: ["array-pointer", "binary-search", "linear-search"],
  },
  {
    id: "sorting",
    label: "Sorting",
    simulators: ["sorting"],
  },
  {
    id: "graphs",
    label: "Graphs",
    simulators: ["graph-algorithms", "dijkstra"],
  },
  {
    id: "trees",
    label: "Trees & Backtracking",
    simulators: ["tree-backtracking", "bst"],
  },
  {
    id: "dp",
    label: "DP & Greedy",
    simulators: ["dynamic-programming", "greedy-huffman"],
  },
  {
    id: "physics",
    label: "Physics",
    simulators: ["physics-derivation"],
  },
  {
    id: "ds",
    label: "Stacks & Queues",
    simulators: ["stack", "queue"],
  },
  {
    id: "os",
    label: "OS & Architecture",
    simulators: [
      "os-concurrency",
      "cpu-scheduling",
      "architecture-pipeline",
      "logic-gates",
    ],
  },
  {
    id: "oop",
    label: "OOP & Concept Flows",
    simulators: ["oop-runtime", "concept-flow", "distributed-systems"],
  },
  {
    id: "net-sec",
    label: "Networks & Security",
    simulators: ["networking", "crypto-security"],
  },
  {
    id: "math-db",
    label: "Math, AI & DBMS",
    simulators: [
      "math-plots",
      "database-relational",
      "automata-compiler",
      "neural-net",
    ],
  },
];

const TOPIC_SLUG_FOR_SIM: Partial<Record<SimulatorId, string>> = {
  "array-pointer": "cseg1041-u3",
  "tree-backtracking": "cseg3053-u5",
  "dynamic-programming": "cseg3053-u4",
  "greedy-huffman": "cseg3053-u3",
  "physics-derivation": "phys1036-u1",
  "binary-search": "binary-search",
  "linear-search": "linear-search",
  "graph-algorithms": "cseg3053-u3",
  "os-concurrency": "cseg2060-u3",
  "architecture-pipeline": "cseg1032-u6",
  "oop-runtime": "cseg1044-u2",
  "concept-flow": "cseg3015-u1",
  "cpu-scheduling": "cseg2060-u2",
  networking: "cseg2080-u5",
  "database-relational": "cseg2072-u1",
  "math-plots": "math1059-u1",
  "crypto-security": "cseg3040-u3",
  "automata-compiler": "cseg3055-u1",
  "distributed-systems": "cseg4042-u4",
  "logic-gates": "eceg1012-u2",
  "neural-net": "csds4004p-u1",
};

function labelFor(id: SimulatorId): string {
  return SIMULATOR_CATALOG.find((s) => s.id === id)?.label ?? id;
}

const DOMAIN_SCHEMATIC_MAP: Record<
  string,
  "memory-bridge" | "cpu-pipeline" | "tree-merge" | CuratedHairlineKind
> = {
  arrays: "memory-bridge",
  sorting: "branches",
  graphs: "relay",
  trees: "tree-merge",
  dp: "plot",
  physics: "relay",
  ds: "stack",
  os: "cpu-pipeline",
  oop: "hub",
  "net-sec": "router",
  "math-db": "cabinet",
};

function DomainSchematicPreview({ categoryId }: { categoryId: string }) {
  const kind = DOMAIN_SCHEMATIC_MAP[categoryId] ?? "branches";
  if (kind === "memory-bridge") return <MemoryBridgeFigure plate="sunken" />;
  if (kind === "cpu-pipeline") return <CpuPipelineFigure plate="sunken" />;
  if (kind === "tree-merge") return <TreeMergeFigure plate="sunken" />;
  return <CuratedHairline kind={kind} plate="sunken" />;
}

export function StandaloneVisualizerLab() {
  const [browseMode, setBrowseMode] = useState<"domain" | "subject">("domain");
  const [categoryId, setCategoryId] = useState<string>("arrays");
  const [selected, setSelected] = useState<SimulatorId>("array-pointer");

  const [subjectCode, setSubjectCode] = useState<string>(
    VISUALIZER_SUBJECT_INDEX[0]?.code ?? "CSEG1027",
  );
  const activeSubject =
    VISUALIZER_SUBJECT_INDEX.find((s) => s.code === subjectCode) ??
    VISUALIZER_SUBJECT_INDEX[0]!;
  const [topicSlug, setTopicSlug] = useState<string>(
    activeSubject.topics[0]?.slug ?? "cseg1027-u1",
  );
  const activeTopic =
    activeSubject.topics.find((t) => t.slug === topicSlug) ??
    activeSubject.topics[0]!;

  const activeCategory =
    DOMAIN_CATEGORIES.find((c) => c.id === categoryId) ?? DOMAIN_CATEGORIES[0]!;
  const activeItem = SIMULATOR_CATALOG.find((s) => s.id === selected);

  function handleSelectCategory(cat: DomainCategory) {
    setCategoryId(cat.id);
    if (!cat.simulators.includes(selected)) {
      setSelected(cat.simulators[0]!);
    }
  }

  function handleSelectSubject(code: string) {
    setSubjectCode(code);
    const subj = VISUALIZER_SUBJECT_INDEX.find((s) => s.code === code);
    if (subj?.topics[0]) setTopicSlug(subj.topics[0].slug);
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: "1rem",
        minWidth: 0,
      }}
    >
      {/* Browse mode toggle + live domain Hairline schematic */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          padding: "16px 20px",
          borderRadius: "12px",
          background: "var(--surface)",
          border: "2px solid var(--border-ink)",
          boxShadow: "5px 5px 0 #000000",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "0.65rem",
            minWidth: 0,
            flex: "1 1 18rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <PokedexLensStrip size="lg" />
            <span
              className="mono"
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "var(--accent-volt)",
              }}
            >
              {browseMode === "domain"
                ? activeCategory.label
                : `${activeSubject.code} · Unit ${activeTopic.unitNumber}`}
            </span>
          </div>
          <SegmentedControl
            value={browseMode}
            onChange={(val) => setBrowseMode(val as "domain" | "subject")}
            label="Visualizer browse mode"
            size="md"
          >
            <SegmentedControlItem
              value="domain"
              label={`By Domain (${SIMULATOR_CATALOG.length})`}
            />
            <SegmentedControlItem
              value="subject"
              label={`By Subject (${VISUALIZER_SUBJECT_INDEX.length})`}
            />
          </SegmentedControl>
        </div>

        <div
          style={{ width: "168px", flexShrink: 0, marginInline: "auto" }}
          aria-hidden="true"
        >
          <PokedexScreenBezel>
            <DomainSchematicPreview categoryId={activeCategory.id} />
          </PokedexScreenBezel>
        </div>
      </div>

      {browseMode === "domain" ? (
        <>
          <div
            style={{
              borderRadius: "10px",
              background: "var(--surface)",
              border: "2px solid var(--border-ink)",
              boxShadow: "3px 3px 0 #000000",
              padding: "4px 8px",
              overflowX: "auto",
            }}
          >
            <TabList
              role="tablist"
              aria-label="Visualizer domain categories"
              value={activeCategory.id}
              onChange={(val) => {
                const cat = DOMAIN_CATEGORIES.find((c) => c.id === val);
                if (cat) handleSelectCategory(cat);
              }}
              hasDivider={false}
              size="md"
            >
              {DOMAIN_CATEGORIES.map((cat) => (
                <Tab key={cat.id} value={cat.id} label={cat.label} />
              ))}
            </TabList>
          </div>

          {activeCategory.simulators.length > 1 && (
            <div
              className={styles.tabRow}
              role="group"
              aria-label={`${activeCategory.label} simulators`}
            >
              {activeCategory.simulators.map((id) => {
                const isActive = id === selected;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isActive}
                    className={
                      isActive
                        ? `${styles.pill} ${styles.pillActive}`
                        : styles.pill
                    }
                    onClick={() => setSelected(id)}
                  >
                    {labelFor(id)}
                  </button>
                );
              })}
            </div>
          )}

          <VisualizerRegistry
            key={`domain-${selected}`}
            topicSlug={TOPIC_SLUG_FOR_SIM[selected] ?? selected}
            topicTitle={activeItem?.label}
            hideExploreBar
          />
        </>
      ) : (
        <>
          <div className={styles.row} style={{ alignItems: "flex-end" }}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>Subject (Semesters 1–8)</span>
              <select
                className={styles.input}
                value={activeSubject.code}
                onChange={(e) => handleSelectSubject(e.target.value)}
              >
                {VISUALIZER_SUBJECT_INDEX.map((subj) => (
                  <option key={subj.code} value={subj.code}>
                    Sem {subj.semester} · {subj.code} — {subj.title}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>Unit / Topic</span>
              <select
                className={styles.input}
                value={activeTopic.slug}
                onChange={(e) => setTopicSlug(e.target.value)}
              >
                {activeSubject.topics.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    Unit {t.unitNumber}: {t.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <VisualizerRegistry
            key={`subj-${activeTopic.slug}`}
            topicSlug={activeTopic.slug}
            topicTitle={activeTopic.title}
            subjectTitle={activeSubject.title}
            hideExploreBar
          />
        </>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { VisualizerRegistry } from "@/components/visualizers/VisualizerRegistry";
import {
  SIMULATOR_CATALOG,
  type SimulatorId,
} from "@/lib/simulations/registry";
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
    id: "trees",
    label: "Trees & Backtracking",
    simulators: ["tree-backtracking", "bst"],
  },
  {
    id: "dp",
    label: "Dynamic Programming",
    simulators: ["dynamic-programming"],
  },
  {
    id: "ds",
    label: "Data Structures",
    simulators: ["stack", "queue", "dijkstra"],
  },
  {
    id: "os",
    label: "OS & Systems",
    simulators: ["cpu-scheduling", "logic-gates", "distributed-systems"],
  },
  {
    id: "net-sec",
    label: "Networks & Security",
    simulators: ["networking", "crypto-security"],
  },
  {
    id: "math-db",
    label: "Math & Databases",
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
  "tree-backtracking": "cseg1043-u4",
  "dynamic-programming": "cseg1027-u3",
  "binary-search": "binary-search",
  "linear-search": "linear-search",
  "cpu-scheduling": "cseg2060-u2",
  networking: "cseg2080-u5",
  "database-relational": "cseg2072-u1",
  "math-plots": "math1059-u1",
  "crypto-security": "cseg3040-u3",
  "automata-compiler": "cseg3055-u1",
  "distributed-systems": "cseg4042-u4",
  "logic-gates": "cseg1032-u2",
  "neural-net": "csds4004p-u1",
};

function labelFor(id: SimulatorId): string {
  return SIMULATOR_CATALOG.find((s) => s.id === id)?.label ?? id;
}

export function StandaloneVisualizerLab() {
  const [categoryId, setCategoryId] = useState<string>("arrays");
  const [selected, setSelected] = useState<SimulatorId>("array-pointer");

  const activeCategory =
    DOMAIN_CATEGORIES.find((c) => c.id === categoryId) ?? DOMAIN_CATEGORIES[0]!;
  const activeItem = SIMULATOR_CATALOG.find((s) => s.id === selected);

  function handleSelectCategory(cat: DomainCategory) {
    setCategoryId(cat.id);
    if (!cat.simulators.includes(selected)) {
      setSelected(cat.simulators[0]!);
    }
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
      {/* Clean Domain Category Selector */}
      <div
        role="tablist"
        aria-label="Visualizer domain categories"
        style={{
          display: "flex",
          flexWrap: "nowrap",
          gap: "0.3rem",
          padding: "4px",
          borderRadius: "10px",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          overflowX: "auto",
        }}
      >
        {DOMAIN_CATEGORIES.map((cat) => {
          const isActive = cat.id === activeCategory.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectCategory(cat)}
              style={{
                appearance: "none",
                border: 0,
                borderRadius: "7px",
                background: isActive ? "var(--accent-ui-tint)" : "transparent",
                color: isActive
                  ? "var(--accent-hover)"
                  : "var(--text-secondary)",
                fontFamily: "var(--font-sans)",
                fontSize: "0.84rem",
                fontWeight: 500,
                padding: "0.45rem 0.85rem",
                minHeight: "36px",
                whiteSpace: "nowrap",
                flexShrink: 0,
                cursor: "pointer",
                transition: "background-color 140ms ease, color 140ms ease",
              }}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Compact Sub-Simulator Picker only when category has >1 simulator */}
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
                  isActive ? `${styles.pill} ${styles.pillActive}` : styles.pill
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
        key={selected}
        topicSlug={TOPIC_SLUG_FOR_SIM[selected] ?? selected}
        topicTitle={activeItem?.label}
        hideExploreBar
      />
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import type { ContentBlockResponse } from "@praxis/contracts";
import { SearchVisualizer } from "@/components/SearchVisualizer";
import { AutomataCompilerVisualizer } from "@/components/visualizers/AutomataCompilerVisualizer";
import { CpuSchedulingVisualizer } from "@/components/visualizers/CpuSchedulingVisualizer";
import { CryptoSecurityVisualizer } from "@/components/visualizers/CryptoSecurityVisualizer";
import { DatabaseRelationalVisualizer } from "@/components/visualizers/DatabaseRelationalVisualizer";
import { DataStructureVisualizer } from "@/components/visualizers/DataStructureVisualizer";
import { DistributedSystemVisualizer } from "@/components/visualizers/DistributedSystemVisualizer";
import { LogicGateVisualizer } from "@/components/visualizers/LogicGateVisualizer";
import { MathFunctionPlotter } from "@/components/visualizers/MathFunctionPlotter";
import { NetworkPacketVisualizer } from "@/components/visualizers/NetworkPacketVisualizer";
import { NeuralNetVisualizer } from "@/components/visualizers/NeuralNetVisualizer";
import { SortingVisualizer } from "@/components/visualizers/SortingVisualizer";
import {
  SIMULATOR_CATALOG,
  resolveVisualizersForTopic,
  type SimulatorId,
} from "@/lib/simulations/registry";
import type { SearchAlgorithm } from "@/lib/simulations/searching";
import styles from "./ConceptVisualizers.module.css";

export interface VisualizerRegistryProps {
  topicSlug: string;
  topicTitle?: string;
  subjectTitle?: string;
  unitTitle?: string;
  simulationBlock?: ContentBlockResponse | null;
}

const DEFAULT_SEARCH_CONFIG: Record<
  SearchAlgorithm,
  { array: number[]; target: number }
> = {
  "binary-search": {
    array: [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
    target: 37,
  },
  "linear-search": {
    array: [14, 7, 29, 3, 18, 42, 11],
    target: 18,
  },
};

function labelForSimulator(id: SimulatorId): string {
  return SIMULATOR_CATALOG.find((item) => item.id === id)?.label ?? id;
}

function parseSearchConfig(
  block: ContentBlockResponse | null | undefined,
  algorithm: SearchAlgorithm,
): { defaultArray: number[]; defaultTarget: number; matchesBlock: boolean } {
  const defaults = DEFAULT_SEARCH_CONFIG[algorithm];
  if (!block || block.content_kind !== "simulation_ref") {
    return {
      defaultArray: defaults.array,
      defaultTarget: defaults.target,
      matchesBlock: false,
    };
  }
  const payload = block.payload_json;
  const blockAlgo: SearchAlgorithm =
    payload.algorithm === "linear-search" ? "linear-search" : "binary-search";
  if (blockAlgo !== algorithm) {
    return {
      defaultArray: defaults.array,
      defaultTarget: defaults.target,
      matchesBlock: false,
    };
  }
  const rawArr = Array.isArray(payload.defaultArray)
    ? payload.defaultArray.filter((v): v is number => typeof v === "number")
    : defaults.array;
  const rawTarget =
    typeof payload.defaultTarget === "number"
      ? payload.defaultTarget
      : defaults.target;
  return {
    defaultArray: rawArr.length > 0 ? rawArr : defaults.array,
    defaultTarget: rawTarget,
    matchesBlock: true,
  };
}

export function VisualizerRegistry({
  topicSlug,
  topicTitle,
  subjectTitle,
  unitTitle,
  simulationBlock,
}: VisualizerRegistryProps) {
  const simulationRef =
    simulationBlock?.content_kind === "simulation_ref" &&
    typeof simulationBlock.payload_json?.algorithm === "string"
      ? simulationBlock.payload_json.algorithm
      : null;

  const resolvedIds = useMemo(
    () =>
      resolveVisualizersForTopic({
        slug: topicSlug,
        title: topicTitle,
        subjectTitle,
        unitTitle,
        simulationRef,
      }),
    [topicSlug, topicTitle, subjectTitle, unitTitle, simulationRef],
  );

  const [selectedId, setSelectedId] = useState<SimulatorId | null>(
    () => resolvedIds[0] ?? null,
  );
  const [showExplore, setShowExplore] = useState(false);

  const activeId = selectedId;

  function renderSimulator(id: SimulatorId) {
    if (id === "binary-search" || id === "linear-search") {
      const cfg = parseSearchConfig(simulationBlock, id);
      return (
        <div>
          {cfg.matchesBlock && simulationBlock && (
            <div className="viz-intro">
              <h2 className="lesson-heading">{simulationBlock.title}</h2>
              {simulationBlock.body_markdown && (
                <p className="viz-sub">{simulationBlock.body_markdown}</p>
              )}
            </div>
          )}
          <SearchVisualizer
            key={`${id}-${cfg.matchesBlock ? "block" : "default"}`}
            algorithm={id}
            defaultArray={cfg.defaultArray}
            defaultTarget={cfg.defaultTarget}
          />
        </div>
      );
    }

    if (id === "stack" || id === "queue" || id === "bst" || id === "dijkstra") {
      return <DataStructureVisualizer key={id} kind={id} />;
    }

    if (id === "sorting") return <SortingVisualizer />;
    if (id === "cpu-scheduling") return <CpuSchedulingVisualizer />;
    if (id === "networking") return <NetworkPacketVisualizer />;
    if (id === "neural-net") return <NeuralNetVisualizer />;
    if (id === "math-plots") return <MathFunctionPlotter />;
    if (id === "database-relational") return <DatabaseRelationalVisualizer />;
    if (id === "automata-compiler") return <AutomataCompilerVisualizer />;
    if (id === "crypto-security") return <CryptoSecurityVisualizer />;
    if (id === "distributed-systems") return <DistributedSystemVisualizer />;
    return <LogicGateVisualizer />;
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      {resolvedIds.length > 1 && (
        <div
          className={styles.tabRow}
          role="group"
          aria-label="Matched interactive visualizers"
        >
          {resolvedIds.map((id) => (
            <button
              key={id}
              type="button"
              className={
                activeId === id
                  ? `${styles.pill} ${styles.pillActive}`
                  : styles.pill
              }
              aria-pressed={activeId === id}
              onClick={() => setSelectedId(id)}
            >
              {labelForSimulator(id)}
            </button>
          ))}
        </div>
      )}

      {activeId && renderSimulator(activeId)}

      <div className={styles.registryExplore}>
        <div className={styles.row} style={{ alignItems: "center" }}>
          <button
            type="button"
            className={styles.pill}
            aria-expanded={showExplore}
            onClick={() => setShowExplore((open) => !open)}
          >
            {showExplore
              ? "Hide All Simulators"
              : `Explore All Simulators (${SIMULATOR_CATALOG.length})`}
          </button>
          {activeId && resolvedIds.length === 0 && (
            <button
              type="button"
              className={styles.pill}
              onClick={() => setSelectedId(null)}
            >
              Close simulator
            </button>
          )}
          <span className={styles.hint}>
            {activeId && !resolvedIds.includes(activeId)
              ? `Exploring: ${labelForSimulator(activeId)}`
              : "Switch to any interactive CSE simulator."}
          </span>
        </div>

        {showExplore && (
          <div
            className={styles.registryBar}
            role="group"
            aria-label="All interactive CSE simulators"
          >
            {SIMULATOR_CATALOG.map((item) => (
              <button
                key={item.id}
                type="button"
                className={
                  activeId === item.id
                    ? `${styles.pill} ${styles.pillActive}`
                    : styles.pill
                }
                aria-pressed={activeId === item.id}
                onClick={() => setSelectedId(item.id)}
              >
                <span>{item.label}</span>
                <span style={{ opacity: 0.65 }}> · {item.domain}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

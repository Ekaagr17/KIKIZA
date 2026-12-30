"use client";

import { useMemo, useState } from "react";
import type { ContentBlockResponse } from "@kikiza/contracts";
import { SearchVisualizer } from "@/components/SearchVisualizer";
import { ArchitecturePipelineVisualizer } from "@/components/visualizers/ArchitecturePipelineVisualizer";
import { ArrayPointerVisualizer } from "@/components/visualizers/ArrayPointerVisualizer";
import { AutomataCompilerVisualizer } from "@/components/visualizers/AutomataCompilerVisualizer";
import { ConceptFlowVisualizer } from "@/components/visualizers/ConceptFlowVisualizer";
import { CpuSchedulingVisualizer } from "@/components/visualizers/CpuSchedulingVisualizer";
import { CryptoSecurityVisualizer } from "@/components/visualizers/CryptoSecurityVisualizer";
import { DatabaseRelationalVisualizer } from "@/components/visualizers/DatabaseRelationalVisualizer";
import { DataStructureVisualizer } from "@/components/visualizers/DataStructureVisualizer";
import { DistributedSystemVisualizer } from "@/components/visualizers/DistributedSystemVisualizer";
import { DynamicProgrammingVisualizer } from "@/components/visualizers/DynamicProgrammingVisualizer";
import { GraphAlgorithmVisualizer } from "@/components/visualizers/GraphAlgorithmVisualizer";
import { GreedyHuffmanVisualizer } from "@/components/visualizers/GreedyHuffmanVisualizer";
import { InputDataBar } from "@/components/visualizers/InputDataBar";
import { LogicGateVisualizer } from "@/components/visualizers/LogicGateVisualizer";
import { MathFunctionPlotter } from "@/components/visualizers/MathFunctionPlotter";
import { NetworkPacketVisualizer } from "@/components/visualizers/NetworkPacketVisualizer";
import { NeuralNetVisualizer } from "@/components/visualizers/NeuralNetVisualizer";
import { OopRuntimeVisualizer } from "@/components/visualizers/OopRuntimeVisualizer";
import { OsConcurrencyVisualizer } from "@/components/visualizers/OsConcurrencyVisualizer";
import { PhysicsDerivationVisualizer } from "@/components/visualizers/PhysicsDerivationVisualizer";
import { SortingVisualizer } from "@/components/visualizers/SortingVisualizer";
import { TreeBacktrackingVisualizer } from "@/components/visualizers/TreeBacktrackingVisualizer";
import type { ArchMode } from "@/lib/simulations/architecture-pipeline";
import type { ArrayPointerMode } from "@/lib/simulations/array-pointer";
import type { AutomataMode } from "@/lib/simulations/automata-compiler";
import type { CryptoMode } from "@/lib/simulations/crypto-security";
import type { DbMode } from "@/lib/simulations/database-relational";
import type { DistMode } from "@/lib/simulations/distributed-systems";
import type { DpMode } from "@/lib/simulations/dynamic-programming";
import type { GraphAlgoMode } from "@/lib/simulations/graph-algorithms";
import type { CircuitKind } from "@/lib/simulations/logic-gates";
import type { MathPlotMode } from "@/lib/simulations/math-plots";
import type { NetworkScenario } from "@/lib/simulations/networking";
import type { OopRuntimeMode } from "@/lib/simulations/oop-runtime";
import type { OsConcurrencyMode } from "@/lib/simulations/os-concurrency";
import type { PhysicsMode } from "@/lib/simulations/physics-derivation";
import {
  SIMULATOR_CATALOG,
  resolveVisualizersForTopic,
  type SimulatorId,
} from "@/lib/simulations/registry";
import type { SearchAlgorithm } from "@/lib/simulations/searching";
import {
  getTopicBlueprint,
  type TopicCodeChallenge,
} from "@/lib/simulations/topic-blueprints";
import type { TreeBacktrackMode } from "@/lib/simulations/tree-backtracking";
import styles from "./ConceptVisualizers.module.css";

const SELF_INPUT_BAR_ENGINES = new Set<SimulatorId>([
  "graph-algorithms",
  "os-concurrency",
  "architecture-pipeline",
  "oop-runtime",
  "concept-flow",
  "greedy-huffman",
  "physics-derivation",
  "dynamic-programming",
]);

export interface VisualizerRegistryProps {
  topicSlug: string;
  topicTitle?: string;
  subjectTitle?: string;
  unitTitle?: string;
  simulationBlock?: ContentBlockResponse | null;
  onLaunchCodeChallenge?: (challenge: TopicCodeChallenge) => void;
  hideExploreBar?: boolean;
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
  onLaunchCodeChallenge,
  hideExploreBar = false,
}: VisualizerRegistryProps) {
  const blueprint = useMemo(() => getTopicBlueprint(topicSlug), [topicSlug]);

  const simulationRef =
    simulationBlock?.content_kind === "simulation_ref" &&
    typeof simulationBlock.payload_json?.algorithm === "string"
      ? simulationBlock.payload_json.algorithm
      : null;

  const resolvedIds = useMemo(() => {
    if (blueprint) return [blueprint.simulatorId];
    const fromRules = resolveVisualizersForTopic({
      slug: topicSlug,
      title: topicTitle,
      subjectTitle,
      unitTitle,
      simulationRef,
    });
    return fromRules.length > 0
      ? fromRules
      : (["concept-flow"] as SimulatorId[]);
  }, [
    blueprint,
    topicSlug,
    topicTitle,
    subjectTitle,
    unitTitle,
    simulationRef,
  ]);

  const [selectedId, setSelectedId] = useState<SimulatorId | null>(
    () => resolvedIds[0] ?? "concept-flow",
  );
  const [showExplore, setShowExplore] = useState(false);

  const activeId = selectedId;
  const isBlueprintActive =
    blueprint !== null && activeId === blueprint.simulatorId;
  const initMode = isBlueprintActive ? blueprint.initialMode : undefined;
  const launchChallenge =
    blueprint?.codeChallenge && onLaunchCodeChallenge
      ? () => onLaunchCodeChallenge(blueprint.codeChallenge!)
      : undefined;

  const fallbackPills = useMemo(() => {
    if (isBlueprintActive && blueprint.inputSummary.length > 0) {
      return blueprint.inputSummary;
    }
    if (activeId === "binary-search" || activeId === "linear-search") {
      const cfg = parseSearchConfig(simulationBlock, activeId);
      return [
        { label: "Array", value: `[${cfg.defaultArray.join(", ")}]` },
        { label: "Target", value: String(cfg.defaultTarget) },
      ];
    }
    return [
      { label: "Topic", value: topicTitle ?? topicSlug },
      { label: "Engine", value: activeId ? labelForSimulator(activeId) : "—" },
    ];
  }, [
    isBlueprintActive,
    blueprint,
    activeId,
    simulationBlock,
    topicTitle,
    topicSlug,
  ]);

  function renderSimulator(id: SimulatorId) {
    if (id === "graph-algorithms") {
      return (
        <GraphAlgorithmVisualizer
          key={`graph-${topicSlug}-${initMode ?? "bfs"}`}
          initialMode={(initMode as GraphAlgoMode) || "bfs"}
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "os-concurrency") {
      return (
        <OsConcurrencyVisualizer
          key={`os-conc-${topicSlug}-${initMode ?? "ipc-race"}`}
          initialMode={(initMode as OsConcurrencyMode) || "ipc-race"}
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "architecture-pipeline") {
      return (
        <ArchitecturePipelineVisualizer
          key={`arch-${topicSlug}-${initMode ?? "pipeline-5"}`}
          initialMode={(initMode as ArchMode) || "pipeline-5"}
          title={isBlueprintActive ? blueprint.headline : undefined}
        />
      );
    }

    if (id === "oop-runtime") {
      return (
        <OopRuntimeVisualizer
          key={`oop-${topicSlug}-${initMode ?? "vtable-dispatch"}`}
          initialMode={(initMode as OopRuntimeMode) || "vtable-dispatch"}
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "concept-flow") {
      return (
        <ConceptFlowVisualizer
          key={`cflow-${topicSlug}`}
          spec={isBlueprintActive ? blueprint.conceptFlow : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "array-pointer") {
      return (
        <ArrayPointerVisualizer
          key={`array-pointer-${initMode ?? "default"}`}
          initialMode={(initMode as ArrayPointerMode) || "array-reverse"}
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "tree-backtracking") {
      return (
        <TreeBacktrackingVisualizer
          key={`tree-bt-${initMode ?? "default"}`}
          initialMode={(initMode as TreeBacktrackMode) || "bst-build"}
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "dynamic-programming") {
      return (
        <DynamicProgrammingVisualizer
          key={`dp-${initMode ?? "default"}`}
          initialMode={(initMode as DpMode) || "knapsack-01"}
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "greedy-huffman") {
      return (
        <GreedyHuffmanVisualizer
          key="greedy-huffman"
          title={isBlueprintActive ? blueprint.headline : undefined}
          onOpenCode={launchChallenge}
        />
      );
    }

    if (id === "physics-derivation") {
      return (
        <PhysicsDerivationVisualizer
          key={`phys-${initMode ?? "optical-fibre"}`}
          initialMode={(initMode as PhysicsMode) || "optical-fibre"}
          title={isBlueprintActive ? blueprint.headline : undefined}
        />
      );
    }

    if (id === "binary-search" || id === "linear-search") {
      const cfg = parseSearchConfig(simulationBlock, id);
      return (
        <SearchVisualizer
          key={`${id}-${cfg.matchesBlock ? "block" : "default"}`}
          algorithm={id}
          defaultArray={cfg.defaultArray}
          defaultTarget={cfg.defaultTarget}
        />
      );
    }

    if (id === "stack" || id === "queue" || id === "bst" || id === "dijkstra") {
      return <DataStructureVisualizer key={id} kind={id} />;
    }

    if (id === "sorting") return <SortingVisualizer />;
    if (id === "cpu-scheduling") return <CpuSchedulingVisualizer />;
    if (id === "networking") {
      return (
        <NetworkPacketVisualizer
          key={`net-${initMode ?? "default"}`}
          initialMode={(initMode as NetworkScenario) || "tcp-handshake"}
        />
      );
    }
    if (id === "neural-net") return <NeuralNetVisualizer />;
    if (id === "math-plots") {
      return (
        <MathFunctionPlotter
          key={`math-${initMode ?? "default"}`}
          initialMode={(initMode as MathPlotMode) || "calculus"}
        />
      );
    }
    if (id === "database-relational") {
      return (
        <DatabaseRelationalVisualizer
          key={`db-${initMode ?? "default"}`}
          initialMode={(initMode as DbMode) || "sql-join"}
        />
      );
    }
    if (id === "automata-compiler") {
      return (
        <AutomataCompilerVisualizer
          key={`aut-${initMode ?? "default"}`}
          initialMode={(initMode as AutomataMode) || "dfa"}
        />
      );
    }
    if (id === "crypto-security") {
      return (
        <CryptoSecurityVisualizer
          key={`crypto-${initMode ?? "default"}`}
          initialMode={(initMode as CryptoMode) || "caesar"}
        />
      );
    }
    if (id === "distributed-systems") {
      return (
        <DistributedSystemVisualizer
          key={`dist-${initMode ?? "default"}`}
          initialMode={(initMode as DistMode) || "raft"}
        />
      );
    }
    return (
      <LogicGateVisualizer
        key={`logic-${initMode ?? "default"}`}
        initialMode={(initMode as CircuitKind) || "half-adder"}
      />
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: "0.85rem",
        minWidth: 0,
      }}
    >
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

      {activeId && !SELF_INPUT_BAR_ENGINES.has(activeId) && (
        <InputDataBar items={fallbackPills} />
      )}

      {activeId && renderSimulator(activeId)}

      {launchChallenge &&
        activeId !== "array-pointer" &&
        activeId !== "tree-backtracking" &&
        activeId !== "dynamic-programming" &&
        activeId !== "graph-algorithms" &&
        activeId !== "os-concurrency" &&
        activeId !== "oop-runtime" &&
        activeId !== "concept-flow" && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className={styles.codeLinkBtn}
              onClick={launchChallenge}
            >
              Write Code in KIKIZA LIVE
            </button>
          </div>
        )}

      {!hideExploreBar && (
        <div className={styles.registryExplore}>
          <div className={styles.row} style={{ alignItems: "center" }}>
            <button
              type="button"
              className={styles.pill}
              aria-expanded={showExplore}
              onClick={() => setShowExplore((open) => !open)}
            >
              {showExplore
                ? "Hide Simulators"
                : `Explore All Simulators (${SIMULATOR_CATALOG.length})`}
            </button>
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
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

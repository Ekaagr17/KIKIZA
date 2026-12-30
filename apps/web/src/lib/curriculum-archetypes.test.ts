import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ARCHETYPE_LABELS,
  chooseDefaultTab,
  resolveWorkspaceTabs,
  SUBJECT_KIND_LABELS,
} from "./curriculum-archetypes.ts";

describe("resolveWorkspaceTabs", () => {
  it("exposes live KIKIZA LIVE tab on algorithm_code and hides empty optional tabs", () => {
    const tabs = resolveWorkspaceTabs({
      archetype: "algorithm_code",
      learnCount: 3,
      hasVisualize: true,
      hasExperiment: true,
      hasKikizaLive: false,
      questionCount: 3,
      hasAssess: false,
      reviseCount: 1,
    });
    assert.deepEqual(
      tabs.map((t) => t.id),
      ["learn", "visualize", "experiment", "kikiza_live", "practice", "revise"],
    );
    assert.equal(tabs.find((t) => t.id === "kikiza_live")?.planned, undefined);
    assert.equal(chooseDefaultTab("binary-search", tabs), "visualize");
    assert.equal(chooseDefaultTab("linear-search", tabs), "learn");
  });

  it("omits KIKIZA LIVE on concept_theory and math_derivation topics", () => {
    const tabs = resolveWorkspaceTabs({
      archetype: "math_derivation",
      learnCount: 1,
      hasVisualize: false,
      hasExperiment: false,
      hasKikizaLive: false,
      questionCount: 0,
      hasAssess: false,
      reviseCount: 0,
    });
    assert.deepEqual(
      tabs.map((t) => t.id),
      ["learn"],
    );
    assert.equal(
      chooseDefaultTab("binary-search-midpoint-bounds", tabs),
      "learn",
    );
  });

  it("puts KIKIZA LIVE directly after Learn for lab_practical topics", () => {
    const tabs = resolveWorkspaceTabs({
      archetype: "lab_practical",
      learnCount: 1,
      hasVisualize: false,
      hasExperiment: false,
      hasKikizaLive: false,
      questionCount: 0,
      hasAssess: false,
      reviseCount: 0,
    });
    assert.deepEqual(
      tabs.map((t) => t.id),
      ["learn", "kikiza_live"],
    );
  });

  it("provides human-readable labels for all archetypes and subject kinds", () => {
    assert.equal(ARCHETYPE_LABELS.systems_hardware, "Systems & Hardware");
    assert.equal(SUBJECT_KIND_LABELS.mandatory_non_credit, "Non-Credit");
  });
});

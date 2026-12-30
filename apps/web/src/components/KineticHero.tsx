"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CpuPipelineFigure,
  MemoryBridgeFigure,
  TreeMergeFigure,
} from "@/components/hairline/KikizaHairlineFigures";
import {
  ElementalTypePill,
  PokedexLensStrip,
  PokedexScreenBezel,
  type ElementalDomain,
} from "@/components/pokedex/PokedexPrimitives";
import styles from "./KineticHero.module.css";

const KINETIC_WORDS = [
  "Pointers",
  "Trees",
  "Physics",
  "Circuits",
  "Memory",
] as const;

type StageId = "memory" | "pipeline" | "trees";

const STAGE_ITEMS: ReadonlyArray<{
  id: StageId;
  label: string;
  tag: string;
  domain: ElementalDomain;
  readout: string;
}> = [
  {
    id: "memory",
    label: "Memory",
    tag: "STACK / HEAP",
    domain: "CODE",
    readout: "DECK 1",
  },
  {
    id: "pipeline",
    label: "Pipeline",
    tag: "5-STAGE CPU",
    domain: "SYS",
    readout: "DECK 2",
  },
  {
    id: "trees",
    label: "Trees",
    tag: "MERGE TREE",
    domain: "ALGO",
    readout: "DECK 3",
  },
];

export function KineticHero() {
  const [wordIdx, setWordIdx] = useState(0);
  const [stageId, setStageId] = useState<StageId>("memory");
  const [paused, setPaused] = useState(false);

  // Smooth GPU-only kinetic word cycling (~2.4s), respecting prefers-reduced-motion.
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setWordIdx((i) => (i + 1) % KINETIC_WORDS.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, []);

  // Gentle auto-rotation across the 3 custom Hairline schematics until user interacts.
  useEffect(() => {
    if (paused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setStageId((cur) => {
        const idx = STAGE_ITEMS.findIndex((s) => s.id === cur);
        return STAGE_ITEMS[(idx + 1) % STAGE_ITEMS.length]!.id;
      });
    }, 5200);
    return () => window.clearInterval(timer);
  }, [paused]);

  const activeWord = KINETIC_WORDS[wordIdx]!;
  const activeStage =
    STAGE_ITEMS.find((s) => s.id === stageId) ?? STAGE_ITEMS[0]!;

  return (
    <section className={styles.hero} aria-labelledby="hero-heading">
      <div className={styles.halftoneCorner} aria-hidden="true" />

      <div className={styles.left}>
        <div className={styles.typeStrip} aria-hidden="true">
          <ElementalTypePill type="ALGO" />
          <ElementalTypePill type="SYS" />
          <ElementalTypePill type="NET" />
          <ElementalTypePill type="AI/ML" />
          <ElementalTypePill type="MATH" />
        </div>

        <h1 id="hero-heading" className={styles.headline}>
          Watch{" "}
          <span className={styles.wordSlot} aria-live="polite">
            <span className={styles.wordGhost} aria-hidden="true">
              Circuits
            </span>
            <span key={activeWord} className={styles.wordActive}>
              {activeWord}
            </span>
          </span>{" "}
          actually make sense.
        </h1>

        <div className={styles.actions}>
          <Link href="/learn" className={styles.btnPrimary}>
            Start Now
          </Link>
          <Link href="/visualize" className={styles.btnSecondary}>
            Open Visualizer
          </Link>
        </div>
      </div>

      <div
        className={styles.deckWrap}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
      >
        <div className={styles.deckPanel}>
          <div className={styles.deckHeader}>
            <PokedexLensStrip size="lg" />
            <div className={styles.deckHeaderMeta}>
              <ElementalTypePill
                type={activeStage.domain}
                label={activeStage.tag}
              />
              <span className={styles.deckCode} data-num="true">
                {activeStage.readout}
              </span>
            </div>
          </div>

          <div className={styles.deckBody}>
            <PokedexScreenBezel className={styles.screenStage}>
              <div key={stageId} className={styles.stageFade}>
                {stageId === "memory" && <MemoryBridgeFigure plate="sunken" />}
                {stageId === "pipeline" && <CpuPipelineFigure plate="sunken" />}
                {stageId === "trees" && <TreeMergeFigure plate="sunken" />}
              </div>
            </PokedexScreenBezel>

            <div
              className={styles.stageSwitcher}
              role="tablist"
              aria-label="Preview schematic"
            >
              {STAGE_ITEMS.map((item) => {
                const isSelected = item.id === stageId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={
                      isSelected
                        ? `${styles.switchBtn} ${styles.switchBtnActive}`
                        : styles.switchBtn
                    }
                    onClick={() => {
                      setPaused(true);
                      setStageId(item.id);
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

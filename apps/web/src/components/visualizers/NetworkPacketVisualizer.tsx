"use client";

import { useId, useMemo, useState } from "react";
import {
  calculateIpv4Subnet,
  generateGoBackNTrace,
  generateTcpTrace,
  type NetworkScenario,
} from "@/lib/simulations/networking";
import styles from "./ConceptVisualizers.module.css";

const NODE_X = {
  client: 95,
  router: 340,
  server: 585,
} as const;

export function NetworkPacketVisualizer({
  initialMode = "tcp-handshake",
}: {
  initialMode?: NetworkScenario;
} = {}) {
  const arrowId = `net-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [scenario, setScenario] = useState<NetworkScenario>(initialMode);
  const [dropPacket, setDropPacket] = useState(false);
  const [windowSize, setWindowSize] = useState(3);
  const [cidr, setCidr] = useState("192.168.10.42/24");
  const [stepIdx, setStepIdx] = useState(0);

  const steps = useMemo(() => {
    if (scenario === "go-back-n") {
      return generateGoBackNTrace(windowSize, dropPacket ? 1 : null);
    }
    return generateTcpTrace(dropPacket);
  }, [scenario, dropPacket, windowSize]);

  const subnet = useMemo(() => calculateIpv4Subnet(cidr), [cidr]);
  const safeIdx = Math.min(stepIdx, Math.max(steps.length - 1, 0));
  const step = steps[safeIdx]!;

  return (
    <section
      className={styles.shell}
      aria-label="Computer networks protocol visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Computer Networks Simulator</h3>
          <p className={styles.subtitle}>
            Trace TCP handshakes, Go-Back-N retransmissions, and IPv4 CIDR
            subnetting.
          </p>
        </div>
        <div className={styles.tabRow} role="group" aria-label="Protocol">
          <button
            type="button"
            className={
              scenario === "tcp-handshake"
                ? `${styles.pill} ${styles.pillActive}`
                : styles.pill
            }
            aria-pressed={scenario === "tcp-handshake"}
            onClick={() => {
              setScenario("tcp-handshake");
              setStepIdx(0);
            }}
          >
            TCP Handshake
          </button>
          <button
            type="button"
            className={
              scenario === "go-back-n"
                ? `${styles.pill} ${styles.pillActive}`
                : styles.pill
            }
            aria-pressed={scenario === "go-back-n"}
            onClick={() => {
              setScenario("go-back-n");
              setStepIdx(0);
            }}
          >
            Go-Back-N
          </button>
          <button
            type="button"
            className={
              scenario === "subnetting"
                ? `${styles.pill} ${styles.pillActive}`
                : styles.pill
            }
            aria-pressed={scenario === "subnetting"}
            onClick={() => setScenario("subnetting")}
          >
            Subnetting &amp; IP
          </button>
        </div>
      </div>

      {scenario === "subnetting" ? (
        <>
          <div className={styles.row}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>IPv4 Address / Prefix</span>
              <input
                type="text"
                className={styles.input}
                value={cidr}
                onChange={(e) => setCidr(e.target.value)}
                placeholder="192.168.10.42/24"
              />
            </label>
          </div>
          {!subnet.ok ? (
            <div className={styles.errorBox} role="alert">
              {subnet.error}
            </div>
          ) : (
            <div className={styles.metrics}>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>Network ID</span>
                <span className={`${styles.metricVal} ${styles.accentOk}`}>
                  {subnet.network}/{subnet.prefix}
                </span>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>Subnet Mask</span>
                <span className={styles.metricVal}>{subnet.mask}</span>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>Usable Range</span>
                <span className={`${styles.metricVal} ${styles.accentWarn}`}>
                  {subnet.firstHost} – {subnet.lastHost}
                </span>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>Broadcast</span>
                <span className={styles.metricVal}>{subnet.broadcast}</span>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>Usable Hosts</span>
                <span className={styles.metricVal}>{subnet.usableHosts}</span>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={styles.row}>
            <button
              type="button"
              className={
                dropPacket ? `${styles.pill} ${styles.pillActive}` : styles.pill
              }
              aria-pressed={dropPacket}
              onClick={() => {
                setDropPacket((d) => !d);
                setStepIdx(0);
              }}
            >
              {dropPacket ? "Drop Next Packet: ON" : "Drop Next Packet: OFF"}
            </button>
            {scenario === "go-back-n" && (
              <label className={styles.sliderWrap} style={{ marginLeft: 0 }}>
                <span>Window size: {windowSize}</span>
                <input
                  type="range"
                  min={2}
                  max={4}
                  value={windowSize}
                  onChange={(e) => {
                    setWindowSize(Number(e.target.value));
                    setStepIdx(0);
                  }}
                  className={styles.slider}
                />
              </label>
            )}
          </div>

          <div className={styles.stage}>
            <svg
              viewBox="0 0 680 180"
              className={styles.svg}
              role="img"
              aria-label={`Network packet diagram: ${step.headline}`}
            >
              <defs>
                <marker
                  id={arrowId}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path
                    d="M 0 1.5 L 8.5 5 L 0 8.5 z"
                    fill={
                      step.dropped
                        ? "#f87171"
                        : step.retransmit
                          ? "#d8a657"
                          : "#34d399"
                    }
                  />
                </marker>
              </defs>

              <line
                x1={NODE_X.client}
                y1={92}
                x2={NODE_X.server}
                y2={92}
                stroke="#2f2f39"
                strokeWidth={3}
                strokeDasharray="6 6"
              />

              {(["client", "router", "server"] as const).map((node) => (
                <g key={node}>
                  <rect
                    x={NODE_X[node] - 46}
                    y={60}
                    width={92}
                    height={64}
                    rx={6}
                    fill="#16161f"
                    stroke={
                      node === "router" && step.dropped ? "#f87171" : "#52525e"
                    }
                    strokeWidth={2}
                  />
                  <text
                    x={NODE_X[node]}
                    y={92}
                    textAnchor="middle"
                    fill="#f4f4f5"
                    fontFamily="var(--font-mono)"
                    fontSize={12}
                    fontWeight={600}
                  >
                    {node.toUpperCase()}
                  </text>
                  <text
                    x={NODE_X[node]}
                    y={110}
                    textAnchor="middle"
                    fill="#9ca3af"
                    fontFamily="var(--font-mono)"
                    fontSize={9}
                  >
                    {node === "client"
                      ? step.clientState.slice(0, 16)
                      : node === "server"
                        ? step.serverState.slice(0, 16)
                        : step.dropped
                          ? "PACKET DROP"
                          : "FORWARD"}
                  </text>
                </g>
              ))}

              {/* Active packet arrow */}
              <line
                x1={NODE_X[step.from]}
                y1={42}
                x2={NODE_X[step.to]}
                y2={42}
                stroke={
                  step.dropped
                    ? "#f87171"
                    : step.retransmit
                      ? "#d8a657"
                      : "#34d399"
                }
                strokeWidth={2.5}
                strokeDasharray={step.dropped ? "5 4" : undefined}
                markerEnd={`url(#${arrowId})`}
              />
              <text
                x={(NODE_X[step.from] + NODE_X[step.to]) / 2}
                y={28}
                textAnchor="middle"
                fill={
                  step.dropped
                    ? "#fca5a5"
                    : step.retransmit
                      ? "#d8a657"
                      : "#6ee7b7"
                }
                fontFamily="var(--font-mono)"
                fontSize={11}
                fontWeight={600}
              >
                {step.label}
              </text>
            </svg>
          </div>

          <div className={styles.playback}>
            <button
              type="button"
              className="action-button"
              disabled={safeIdx === 0}
              onClick={() => setStepIdx(0)}
            >
              Reset
            </button>
            <button
              type="button"
              className="action-button"
              disabled={safeIdx === 0}
              onClick={() => setStepIdx((p) => Math.max(0, p - 1))}
            >
              Prev
            </button>
            <button
              type="button"
              className="action-button action-primary"
              disabled={safeIdx >= steps.length - 1}
              onClick={() =>
                setStepIdx((p) => Math.min(steps.length - 1, p + 1))
              }
            >
              Next Packet
            </button>
          </div>

          <div className={styles.narration} aria-live="polite">
            <p className={styles.headline}>{step.headline}</p>
            <p className={styles.explanation}>{step.explanation}</p>
          </div>

          <ol className={styles.logList}>
            {steps.map((s) => (
              <li
                key={s.index}
                className={s.index === safeIdx ? styles.logActive : undefined}
              >
                {s.label} — {s.headline}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

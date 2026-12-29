"use client";

import { useMemo, useState } from "react";
import {
  caesarTransform,
  computeDemoRsa,
  computeDiffieHellman,
  fnv1aHex32,
  hashBitDiff,
  type CryptoMode,
} from "@/lib/simulations/crypto-security";
import styles from "./ConceptVisualizers.module.css";

export function CryptoSecurityVisualizer({
  initialMode = "caesar",
}: {
  initialMode?: CryptoMode;
} = {}) {
  const [mode, setMode] = useState<CryptoMode>(initialMode);
  const [plain, setPlain] = useState("PRAXIS SECURITY");
  const [shift, setShift] = useState(5);

  const [alicePriv, setAlicePriv] = useState(6);
  const [bobPriv, setBobPriv] = useState(15);

  const [rsaMsg, setRsaMsg] = useState(42);
  const [hashA, setHashA] = useState("praxis");
  const [hashB, setHashB] = useState("praxit");

  const cipher = useMemo(() => caesarTransform(plain, shift), [plain, shift]);
  const dh = useMemo(
    () => computeDiffieHellman(23, 5, alicePriv, bobPriv),
    [alicePriv, bobPriv],
  );
  const rsa = useMemo(() => computeDemoRsa(rsaMsg), [rsaMsg]);
  const hA = useMemo(() => fnv1aHex32(hashA), [hashA]);
  const hB = useMemo(() => fnv1aHex32(hashB), [hashB]);
  const diffBits = useMemo(() => hashBitDiff(hA, hB), [hA, hB]);

  return (
    <section
      className={styles.shell}
      aria-label="Interactive cryptography and security visualizer"
    >
      <div className={styles.header}>
        <div>
          <h3 className={styles.title}>Cryptography &amp; Security Lab</h3>
          <p className={styles.subtitle}>
            Explore Caesar shift ciphers, Diffie-Hellman key exchange, RSA
            encrypt/decrypt, and hash avalanche bit changes.
          </p>
        </div>
        <div className={styles.tabRow}>
          {(
            [
              ["caesar", "Caesar Cipher"],
              ["diffie-hellman", "Diffie-Hellman"],
              ["rsa-hash", "RSA & Hash Avalanche"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={
                mode === id
                  ? `${styles.pill} ${styles.pillActive}`
                  : styles.pill
              }
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "caesar" && (
        <>
          <div className={styles.row}>
            <label className={`${styles.field} ${styles.fieldGrow}`}>
              <span className={styles.label}>Plaintext</span>
              <input
                type="text"
                className={styles.input}
                value={plain}
                maxLength={40}
                onChange={(e) => setPlain(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Shift k = {shift}</span>
              <input
                type="range"
                className={styles.slider}
                min={0}
                max={25}
                value={shift}
                onChange={(e) => setShift(Number(e.target.value))}
              />
            </label>
          </div>
          <div className={styles.formulaBox}>
            Ciphertext: <strong className={styles.accentWarn}>{cipher}</strong>
          </div>
        </>
      )}

      {mode === "diffie-hellman" && (
        <>
          <div className={styles.sliderGrid}>
            <label className={styles.field}>
              <span className={styles.label}>
                Alice private a = {alicePriv}
              </span>
              <input
                type="range"
                className={styles.slider}
                min={2}
                max={20}
                value={alicePriv}
                onChange={(e) => setAlicePriv(Number(e.target.value))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Bob private b = {bobPriv}</span>
              <input
                type="range"
                className={styles.slider}
                min={2}
                max={20}
                value={bobPriv}
                onChange={(e) => setBobPriv(Number(e.target.value))}
              />
            </label>
          </div>
          <div className={styles.metrics}>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Public (p=23, g=5)</span>
              <span className={styles.metricVal}>
                A={dh.alicePublic}, B={dh.bobPublic}
              </span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Shared Secret s</span>
              <span className={`${styles.metricVal} ${styles.accentOk}`}>
                Alice={dh.aliceSecret} · Bob={dh.bobSecret} (
                {dh.matched ? "MATCH" : "ERR"})
              </span>
            </div>
          </div>
        </>
      )}

      {mode === "rsa-hash" && (
        <>
          <div className={styles.sliderGrid}>
            <label className={styles.field}>
              <span className={styles.label}>RSA Message m = {rsaMsg}</span>
              <input
                type="range"
                className={styles.slider}
                min={2}
                max={180}
                value={rsaMsg}
                onChange={(e) => setRsaMsg(Number(e.target.value))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Hash Input A</span>
              <input
                type="text"
                className={styles.input}
                value={hashA}
                maxLength={24}
                onChange={(e) => setHashA(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Hash Input B</span>
              <input
                type="text"
                className={styles.input}
                value={hashB}
                maxLength={24}
                onChange={(e) => setHashB(e.target.value)}
              />
            </label>
          </div>
          <div className={styles.formulaBox}>
            Educational RSA (p={rsa.p}, q={rsa.q}, n={rsa.n}, e={rsa.e}, d=
            {rsa.d}) → encrypt({rsaMsg}) ={" "}
            <strong className={styles.accentWarn}>{rsa.ciphertext}</strong> →
            decrypt ={" "}
            <strong className={styles.accentOk}>{rsa.decrypted}</strong>
          </div>
          <div className={styles.metrics}>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>FNV-1a(A)</span>
              <span className={styles.metricVal}>0x{hA}</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>FNV-1a(B)</span>
              <span className={styles.metricVal}>0x{hB}</span>
            </div>
            <div className={styles.metric}>
              <span className={styles.metricLabel}>Hamming Bit Flip</span>
              <span className={`${styles.metricVal} ${styles.accentWarn}`}>
                {diffBits} / 32 bits
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

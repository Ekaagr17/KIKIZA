/**
 * Pure simulation engine for Classical Ciphers, Diffie-Hellman, RSA, and Hash Avalanche.
 */

export type CryptoMode = "caesar" | "diffie-hellman" | "rsa-hash";

export function caesarTransform(text: string, shift: number): string {
  const norm = ((Math.round(shift) % 26) + 26) % 26;
  return text
    .split("")
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90) {
        return String.fromCharCode(((code - 65 + norm) % 26) + 65);
      }
      if (code >= 97 && code <= 122) {
        return String.fromCharCode(((code - 97 + norm) % 26) + 97);
      }
      return ch;
    })
    .join("");
}

export function modPow(base: number, exp: number, mod: number): number {
  let result = 1n;
  let b = BigInt(base) % BigInt(mod);
  let e = BigInt(Math.max(0, Math.round(exp)));
  const m = BigInt(Math.max(1, Math.round(mod)));
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return Number(result);
}

export interface DhResult {
  alicePublic: number;
  bobPublic: number;
  aliceSecret: number;
  bobSecret: number;
  matched: boolean;
}

export function computeDiffieHellman(
  p: number,
  g: number,
  alicePrivate: number,
  bobPrivate: number,
): DhResult {
  const A = modPow(g, alicePrivate, p);
  const B = modPow(g, bobPrivate, p);
  const sA = modPow(B, alicePrivate, p);
  const sB = modPow(A, bobPrivate, p);
  return {
    alicePublic: A,
    bobPublic: B,
    aliceSecret: sA,
    bobSecret: sB,
    matched: sA === sB,
  };
}

export function computeDemoRsa(message: number): {
  p: number;
  q: number;
  n: number;
  e: number;
  d: number;
  ciphertext: number;
  decrypted: number;
} {
  // Small educational primes strictly for visual walkthrough (never for real security!).
  const p = 11;
  const q = 17;
  const n = p * q; // 187
  const e = 7;
  const d = 23; // 7 * 23 = 161 === 1 (mod 160)
  const m = Math.max(0, Math.min(n - 1, Math.round(message)));
  const ciphertext = modPow(m, e, n);
  const decrypted = modPow(ciphertext, d, n);
  return { p, q, n, e, d, ciphertext, decrypted };
}

export function fnv1aHex32(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function hashBitDiff(hexA: string, hexB: string): number {
  const a = Number.parseInt(hexA, 16) >>> 0;
  const b = Number.parseInt(hexB, 16) >>> 0;
  let x = (a ^ b) >>> 0;
  let count = 0;
  while (x > 0) {
    count += x & 1;
    x >>>= 1;
  }
  return count;
}

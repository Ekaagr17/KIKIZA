/**
 * Physics for Computer Engineers (PHYS 1036) simulation metadata & derivations.
 */

export type PhysicsMode =
  | "optical-fibre"
  | "einstein-laser"
  | "em-wave"
  | "quantum-well"
  | "photoelectric"
  | "pn-junction";

export interface PhysicsModeSpec {
  id: PhysicsMode;
  label: string;
  headline: string;
  paramLabel: string;
  paramMin: number;
  paramMax: number;
  paramStep: number;
  defaultParam: number;
  paramUnit: string;
  steps: readonly string[];
}

export const PHYSICS_MODES: Record<PhysicsMode, PhysicsModeSpec> = {
  "optical-fibre": {
    id: "optical-fibre",
    label: "Optical Fibre TIR",
    headline:
      "Total internal reflection, critical angle, and numerical aperture",
    paramLabel: "Core index n₁",
    paramMin: 1.49,
    paramMax: 1.65,
    paramStep: 0.01,
    defaultParam: 1.5,
    paramUnit: "",
    steps: [
      "1. Snell's law at air-core boundary: sin(θₐ) = n₁ sin(90° − θc)",
      "2. Critical angle at core-cladding wall: sin(θc) = n₂ / n₁",
      "3. Numerical aperture: NA = √(n₁² − n₂²)",
      "4. Acceptance angle: θₐ = arcsin(NA) guides rays inside the core",
    ],
  },
  "einstein-laser": {
    id: "einstein-laser",
    label: "Einstein A & B / Laser",
    headline: "Population inversion and stimulated vs. spontaneous emission",
    paramLabel: "Temperature (K)",
    paramMin: 300,
    paramMax: 2400,
    paramStep: 100,
    defaultParam: 1000,
    paramUnit: "K",
    steps: [
      "1. Rate balance at equilibrium: B₁₂ N₁ u(ν) = [A₂₁ + B₂₁ u(ν)] N₂",
      "2. Boltzmann ratio: N₁ / N₂ = exp(hν / kBT)",
      "3. Matching Planck's law gives B₁₂ = B₂₁ and A₂₁/B₂₁ = 8πhν³/c³",
      "4. Ratio R_sp / R_st = exp(hν / kBT) − 1 dominates in the visible band",
    ],
  },
  "em-wave": {
    id: "em-wave",
    label: "EM Plane Wave",
    headline: "Orthogonal E and B fields propagating in phase along +z",
    paramLabel: "Phase angle (°)",
    paramMin: 0,
    paramMax: 360,
    paramStep: 15,
    defaultParam: 45,
    paramUnit: "°",
    steps: [
      "1. Maxwell curl equations: ∇×E = −∂B/∂t and ∇×B = μ₀ε₀ ∂E/∂t",
      "2. Wave equation: ∇²E = μ₀ε₀ ∂²E/∂t² with speed c = 1/√(μ₀ε₀)",
      "3. Transverse orthogonality: E ⊥ B ⊥ k̂",
      "4. Energy flux via Poynting vector: S = (E × B) / μ₀",
    ],
  },
  "quantum-well": {
    id: "quantum-well",
    label: "1D Quantum Well",
    headline: "Standing-wave eigenfunctions and quantized energy levels",
    paramLabel: "Quantum number n",
    paramMin: 1,
    paramMax: 4,
    paramStep: 1,
    defaultParam: 2,
    paramUnit: "",
    steps: [
      "1. Inside 0 < x < L: −(ℏ²/2m) d²ψ/dx² = E ψ(x)",
      "2. Boundary conditions ψ(0) = ψ(L) = 0 quantize kₙ = nπ / L",
      "3. Normalized eigenfunction: ψₙ(x) = √(2/L) sin(nπx / L)",
      "4. Quantized energy: Eₙ = n² h² / (8mL²)",
    ],
  },
  photoelectric: {
    id: "photoelectric",
    label: "Photoelectric Effect",
    headline: "Photon threshold frequency and stopping potential",
    paramLabel: "Photon energy (eV)",
    paramMin: 1.5,
    paramMax: 6.0,
    paramStep: 0.25,
    defaultParam: 3.5,
    paramUnit: "eV",
    steps: [
      "1. Photon energy packet: E = hν = hc / λ",
      "2. Threshold condition: hν ≥ φ (metal work function)",
      "3. Einstein equation: K_max = hν − φ",
      "4. Stopping potential: V₀ = K_max / e (independent of intensity)",
    ],
  },
  "pn-junction": {
    id: "pn-junction",
    label: "PN Junction Bias",
    headline: "Depletion width modulation under forward and reverse bias",
    paramLabel: "Applied bias (V)",
    paramMin: -4.0,
    paramMax: 0.7,
    paramStep: 0.1,
    defaultParam: 0.0,
    paramUnit: "V",
    steps: [
      "1. Carrier diffusion builds fixed acceptor (−) and donor (+) ions",
      "2. Built-in barrier potential V_bi opposes further majority diffusion",
      "3. Forward bias lowers barrier (V_bi − V) and narrows depletion width",
      "4. Reverse bias raises barrier (V_bi + |V|) and widens depletion width",
    ],
  },
};

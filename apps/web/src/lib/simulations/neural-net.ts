/**
 * Pure 2-input perceptron / single-neuron math & gradient descent engine.
 */

export type ActivationFn = "sigmoid" | "relu" | "tanh";

export interface NeuronState {
  x1: number;
  x2: number;
  w1: number;
  w2: number;
  b: number;
  target: number;
  learningRate: number;
  activation: ActivationFn;
}

export interface NeuronEval {
  z: number;
  output: number;
  derivative: number;
  error: number;
  loss: number;
  gradW1: number;
  gradW2: number;
  gradB: number;
}

export function applyActivation(fn: ActivationFn, z: number): number {
  if (fn === "relu") return Math.max(0, z);
  if (fn === "tanh") return Math.tanh(z);
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
}

export function activationDerivative(fn: ActivationFn, z: number): number {
  if (fn === "relu") return z > 0 ? 1 : 0;
  if (fn === "tanh") {
    const t = Math.tanh(z);
    return 1 - t * t;
  }
  const s = applyActivation("sigmoid", z);
  return s * (1 - s);
}

export function evaluateNeuron(state: NeuronState): NeuronEval {
  const z = state.w1 * state.x1 + state.w2 * state.x2 + state.b;
  const output = applyActivation(state.activation, z);
  const derivative = activationDerivative(state.activation, z);
  const error = output - state.target;
  const loss = 0.5 * error * error;
  const delta = error * derivative;
  return {
    z,
    output,
    derivative,
    error,
    loss,
    gradW1: delta * state.x1,
    gradW2: delta * state.x2,
    gradB: delta,
  };
}

export function stepGradientDescent(state: NeuronState): NeuronState {
  const ev = evaluateNeuron(state);
  const lr = state.learningRate;
  const clamp = (v: number) => Math.max(-5, Math.min(5, Number(v.toFixed(4))));
  return {
    ...state,
    w1: clamp(state.w1 - lr * ev.gradW1),
    w2: clamp(state.w2 - lr * ev.gradW2),
    b: clamp(state.b - lr * ev.gradB),
  };
}

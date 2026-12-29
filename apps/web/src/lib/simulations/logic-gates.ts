/**
 * Pure Digital Logic Design simulation engine:
 * Basic Gates, Half Adder, Full Adder, SR Flip-Flop, and 4:1 Multiplexer.
 */

export type CircuitKind =
  "basic-gates" | "half-adder" | "full-adder" | "sr-flip-flop" | "mux-4to1";

export type Bit = 0 | 1;

export interface TruthRow {
  inputs: Bit[];
  outputs: Array<Bit | "X">;
  note?: string;
}

export interface CircuitEvaluation {
  inputLabels: string[];
  outputLabels: string[];
  outputs: Array<Bit | "X">;
  activeRowIndex: number;
  truthTable: TruthRow[];
  summary: string;
}

export function evaluateCircuit(
  kind: CircuitKind,
  rawInputs: readonly Bit[],
  prevQ: Bit = 0,
): CircuitEvaluation {
  const b = (i: number): Bit => (rawInputs[i] === 1 ? 1 : 0);

  if (kind === "basic-gates") {
    const a = b(0);
    const c = b(1);
    const andV: Bit = a & c ? 1 : 0;
    const orV: Bit = a | c ? 1 : 0;
    const xorV: Bit = a ^ c ? 1 : 0;
    const nandV: Bit = andV ? 0 : 1;
    const norV: Bit = orV ? 0 : 1;
    const rows: TruthRow[] = [0, 1].flatMap((ia) =>
      [0, 1].map((ib) => {
        const av: Bit = ia === 1 ? 1 : 0;
        const bv: Bit = ib === 1 ? 1 : 0;
        const an: Bit = av & bv ? 1 : 0;
        const o: Bit = av | bv ? 1 : 0;
        return {
          inputs: [av, bv],
          outputs: [an, o, av ^ bv ? 1 : 0, an ? 0 : 1, o ? 0 : 1],
        };
      }),
    );
    return {
      inputLabels: ["A", "B"],
      outputLabels: ["AND", "OR", "XOR", "NAND", "NOR"],
      outputs: [andV, orV, xorV, nandV, norV],
      activeRowIndex: a * 2 + c,
      truthTable: rows,
      summary: `A=${a}, B=${c} → AND=${andV}, OR=${orV}, XOR=${xorV}`,
    };
  }

  if (kind === "half-adder") {
    const a = b(0);
    const c = b(1);
    const sum: Bit = a ^ c ? 1 : 0;
    const carry: Bit = a & c ? 1 : 0;
    const rows: TruthRow[] = [0, 1].flatMap((ia) =>
      [0, 1].map((ib) => ({
        inputs: [ia as Bit, ib as Bit],
        outputs: [(ia ^ ib) as Bit, (ia & ib) as Bit],
      })),
    );
    return {
      inputLabels: ["A", "B"],
      outputLabels: ["Sum", "Carry"],
      outputs: [sum, carry],
      activeRowIndex: a * 2 + c,
      truthTable: rows,
      summary: `${a} + ${c} = ${carry}${sum}₂ (Sum=${sum}, Carry=${carry})`,
    };
  }

  if (kind === "full-adder") {
    const a = b(0);
    const c = b(1);
    const cin = b(2);
    const total = a + c + cin;
    const sum: Bit = total % 2 === 1 ? 1 : 0;
    const cout: Bit = total >= 2 ? 1 : 0;
    const rows: TruthRow[] = [];
    for (const ia of [0, 1] as const) {
      for (const ib of [0, 1] as const) {
        for (const ic of [0, 1] as const) {
          const t = ia + ib + ic;
          rows.push({
            inputs: [ia, ib, ic],
            outputs: [(t % 2) as Bit, (t >= 2 ? 1 : 0) as Bit],
          });
        }
      }
    }
    return {
      inputLabels: ["A", "B", "Cin"],
      outputLabels: ["Sum", "Cout"],
      outputs: [sum, cout],
      activeRowIndex: a * 4 + c * 2 + cin,
      truthTable: rows,
      summary: `${a} + ${c} + ${cin} = ${total} → Sum=${sum}, Cout=${cout}`,
    };
  }

  if (kind === "sr-flip-flop") {
    const s = b(0);
    const r = b(1);
    let q: Bit | "X" = prevQ;
    let qBar: Bit | "X" = prevQ ? 0 : 1;
    let note = "Hold previous state";
    if (s === 0 && r === 1) {
      q = 0;
      qBar = 1;
      note = "Reset (Q = 0)";
    } else if (s === 1 && r === 0) {
      q = 1;
      qBar = 0;
      note = "Set (Q = 1)";
    } else if (s === 1 && r === 1) {
      q = "X";
      qBar = "X";
      note = "Forbidden / Invalid state!";
    }
    const rows: TruthRow[] = [
      { inputs: [0, 0], outputs: [prevQ, prevQ ? 0 : 1], note: "Hold" },
      { inputs: [0, 1], outputs: [0, 1], note: "Reset" },
      { inputs: [1, 0], outputs: [1, 0], note: "Set" },
      { inputs: [1, 1], outputs: ["X", "X"], note: "Invalid" },
    ];
    return {
      inputLabels: ["S", "R"],
      outputLabels: ["Q", "Q'"],
      outputs: [q, qBar],
      activeRowIndex: s * 2 + r,
      truthTable: rows,
      summary: `S=${s}, R=${r} (prev Q=${prevQ}) → ${note}`,
    };
  }

  // 4:1 Multiplexer: inputs = [S1, S0, D0, D1, D2, D3]
  const s1 = b(0);
  const s0 = b(1);
  const sel = s1 * 2 + s0;
  const dVals: Bit[] = [b(2), b(3), b(4), b(5)];
  const out = dVals[sel] ?? 0;
  const rows: TruthRow[] = [
    { inputs: [0, 0], outputs: [dVals[0]!], note: "Selects D0" },
    { inputs: [0, 1], outputs: [dVals[1]!], note: "Selects D1" },
    { inputs: [1, 0], outputs: [dVals[2]!], note: "Selects D2" },
    { inputs: [1, 1], outputs: [dVals[3]!], note: "Selects D3" },
  ];
  return {
    inputLabels: ["S1", "S0", "D0", "D1", "D2", "D3"],
    outputLabels: ["Y"],
    outputs: [out],
    activeRowIndex: sel,
    truthTable: rows,
    summary: `Select=${s1}${s0}₂ → routes D${sel} (${out}) to output Y`,
  };
}

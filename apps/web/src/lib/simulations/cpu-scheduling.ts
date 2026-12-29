/**
 * Pure OS CPU scheduling engine supporting FCFS, SJF (non-preemptive),
 * Round Robin (with configurable time quantum), and Priority (non-preemptive).
 */

export type SchedulingAlgorithm = "fcfs" | "sjf" | "rr" | "priority";

export interface ProcessInput {
  id: string;
  arrival: number;
  burst: number;
  priority: number;
}

export interface GanttSegment {
  pid: string;
  start: number;
  end: number;
}

export interface ProcessMetrics {
  id: string;
  arrival: number;
  burst: number;
  priority: number;
  completion: number;
  turnaround: number;
  waiting: number;
}

export interface SchedulingStep {
  index: number;
  time: number;
  running: string;
  readyQueue: string[];
  ganttSoFar: GanttSegment[];
  headline: string;
  explanation: string;
}

export interface SchedulingResult {
  algorithm: SchedulingAlgorithm;
  quantum: number;
  gantt: GanttSegment[];
  steps: SchedulingStep[];
  metrics: ProcessMetrics[];
  avgWaiting: number;
  avgTurnaround: number;
}

export const DEFAULT_PROCESSES: readonly ProcessInput[] = [
  { id: "P1", arrival: 0, burst: 5, priority: 2 },
  { id: "P2", arrival: 1, burst: 3, priority: 1 },
  { id: "P3", arrival: 2, burst: 6, priority: 3 },
  { id: "P4", arrival: 4, burst: 2, priority: 2 },
];

function sanitizeProcesses(input: readonly ProcessInput[]): ProcessInput[] {
  return input
    .filter((p) => p.id.trim().length > 0 && p.burst > 0)
    .slice(0, 10)
    .map((p) => ({
      id: p.id.trim().slice(0, 8),
      arrival: Math.max(0, Math.min(50, Math.floor(p.arrival))),
      burst: Math.max(1, Math.min(30, Math.floor(p.burst))),
      priority: Math.max(0, Math.min(10, Math.floor(p.priority))),
    }));
}

export function simulateCpuScheduling(
  algorithm: SchedulingAlgorithm,
  rawProcesses: readonly ProcessInput[],
  rawQuantum = 2,
): SchedulingResult {
  const procs = sanitizeProcesses(rawProcesses);
  const quantum = Math.max(1, Math.min(10, Math.floor(rawQuantum)));
  if (procs.length === 0) {
    return {
      algorithm,
      quantum,
      gantt: [],
      steps: [],
      metrics: [],
      avgWaiting: 0,
      avgTurnaround: 0,
    };
  }

  const gantt: GanttSegment[] = [];
  const steps: SchedulingStep[] = [];
  const completionMap = new Map<string, number>();

  const pushStep = (
    time: number,
    running: string,
    readyQueue: string[],
    headline: string,
    explanation: string,
  ) => {
    steps.push({
      index: steps.length,
      time,
      running,
      readyQueue: [...readyQueue],
      ganttSoFar: [...gantt],
      headline,
      explanation,
    });
  };

  if (algorithm === "rr") {
    const remaining = new Map(procs.map((p) => [p.id, p.burst]));
    const arrived = new Set<string>();
    const queue: ProcessInput[] = [];
    const sorted = [...procs].sort(
      (a, b) => a.arrival - b.arrival || a.id.localeCompare(b.id),
    );
    let time = 0;

    const enqueueArrivals = (upTo: number) => {
      for (const p of sorted) {
        if (!arrived.has(p.id) && p.arrival <= upTo) {
          arrived.add(p.id);
          queue.push(p);
        }
      }
    };

    enqueueArrivals(time);
    while (completionMap.size < sorted.length) {
      if (queue.length === 0) {
        const next = sorted.find((p) => !arrived.has(p.id));
        if (!next) break;
        gantt.push({ pid: "IDLE", start: time, end: next.arrival });
        pushStep(
          next.arrival,
          "IDLE",
          [],
          `CPU idle (${time} → ${next.arrival})`,
          `Waiting for ${next.id} to arrive at t=${next.arrival}.`,
        );
        time = next.arrival;
        enqueueArrivals(time);
      }

      const cur = queue.shift()!;
      const rem = remaining.get(cur.id) ?? 0;
      const slice = Math.min(rem, quantum);
      const start = time;
      const end = time + slice;
      gantt.push({ pid: cur.id, start, end });
      time = end;
      remaining.set(cur.id, rem - slice);
      enqueueArrivals(time);

      if (rem - slice > 0) {
        queue.push(cur);
        pushStep(
          time,
          cur.id,
          queue.map((q) => q.id),
          `${cur.id} ran slice ${start}→${end} (rem ${rem - slice})`,
          `Quantum ${quantum} expired; re-queued ${cur.id} at tail of ready queue.`,
        );
      } else {
        completionMap.set(cur.id, time);
        pushStep(
          time,
          cur.id,
          queue.map((q) => q.id),
          `${cur.id} completed at t=${time}`,
          `Finished remaining ${slice} unit(s) within quantum ${quantum}.`,
        );
      }
    }
  } else {
    const done = new Set<string>();
    let time = 0;

    while (done.size < procs.length) {
      const ready = procs.filter((p) => !done.has(p.id) && p.arrival <= time);
      if (ready.length === 0) {
        const next = procs
          .filter((p) => !done.has(p.id))
          .sort((a, b) => a.arrival - b.arrival)[0]!;
        gantt.push({ pid: "IDLE", start: time, end: next.arrival });
        pushStep(
          next.arrival,
          "IDLE",
          [],
          `CPU idle (${time} → ${next.arrival})`,
          `No ready process until ${next.id} arrives at t=${next.arrival}.`,
        );
        time = next.arrival;
        continue;
      }

      ready.sort((a, b) => {
        if (algorithm === "sjf") {
          return a.burst - b.burst || a.arrival - b.arrival;
        }
        if (algorithm === "priority") {
          return a.priority - b.priority || a.arrival - b.arrival;
        }
        return a.arrival - b.arrival || a.id.localeCompare(b.id);
      });

      const chosen = ready[0]!;
      const rest = ready.slice(1).map((p) => p.id);
      const start = time;
      const end = time + chosen.burst;
      gantt.push({ pid: chosen.id, start, end });
      time = end;
      done.add(chosen.id);
      completionMap.set(chosen.id, end);

      const reason =
        algorithm === "sjf"
          ? `Shortest burst (${chosen.burst})`
          : algorithm === "priority"
            ? `Highest priority (p=${chosen.priority})`
            : `Earliest arrival (t=${chosen.arrival})`;
      pushStep(
        time,
        chosen.id,
        rest,
        `${chosen.id} runs ${start}→${end}`,
        `${reason} among ready processes.`,
      );
    }
  }

  const metrics: ProcessMetrics[] = procs.map((p) => {
    const completion = completionMap.get(p.id) ?? p.arrival + p.burst;
    const turnaround = completion - p.arrival;
    const waiting = turnaround - p.burst;
    return { ...p, completion, turnaround, waiting };
  });

  const avgWaiting =
    metrics.reduce((sum, m) => sum + m.waiting, 0) / metrics.length;
  const avgTurnaround =
    metrics.reduce((sum, m) => sum + m.turnaround, 0) / metrics.length;

  return {
    algorithm,
    quantum,
    gantt,
    steps,
    metrics,
    avgWaiting: Number(avgWaiting.toFixed(2)),
    avgTurnaround: Number(avgTurnaround.toFixed(2)),
  };
}

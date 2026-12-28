// Does adding workers open a vault sooner? Both tasks do the same number of the same squarings.
// In the vault each one needs the one before it. The control is SEPARATE_PUZZLES unrelated chains.
//
// workers is an array of functions (value, count, N) => Promise<value>, one per worker.

import { decrypt, puzzle, unmaskKey } from "./vault.js";

export const WORKER_COUNTS = [1, 2, 4, 8];
const SEPARATE_PUZZLES = 8;

/** Splits total into parts whole numbers that differ by at most one. */
export const split = (total, parts) =>
  Array.from({ length: parts }, (_, i) => Math.floor((total * (i + 1)) / parts) - Math.floor((total * i) / parts));

/** Shares one vault between the workers. Each has to wait for the previous worker's answer. */
export async function attackVault(workers, vault) {
  const { N, a } = puzzle(vault);
  const counts = split(vault.t, workers.length);
  let value = a;
  for (const [i, square] of workers.entries()) value = await square(value, counts[i], N);
  return decrypt(vault, await unmaskKey(vault, value));
}

/** Shares the separate puzzles between the workers, which can all start at once. */
export async function solveSeparatePuzzles(workers, vault) {
  const { N, a } = puzzle(vault);
  const jobs = split(vault.t, SEPARATE_PUZZLES).map((count, i) => ({ value: a + BigInt(i), count }));
  await Promise.all(workers.map(async (square) => {
    for (let job; (job = jobs.pop());) await square(job.value, job.count, N);
  }));
}

export function median(values) {
  const sorted = [...values].sort((x, y) => x - y);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Calls onResult({ task, workers, seconds }) after each timed run. */
export async function runBreachTest(workers, vault, rounds, onResult) {
  for (let round = 0; round < rounds; round++) {
    // Alternating the order stops the laptop heating up from favouring either end.
    const counts = round % 2 ? WORKER_COUNTS.toReversed() : WORKER_COUNTS;
    for (const count of counts) {
      for (const [task, run] of [["vault", attackVault], ["control", solveSeparatePuzzles]]) {
        const start = performance.now();
        await run(workers.slice(0, count), vault);
        onResult({ task, workers: count, seconds: (performance.now() - start) / 1000 });
      }
    }
  }
}

/** One row per worker count, with { median, min, max } for each task that has results so far. */
export function summarise(results) {
  return WORKER_COUNTS.map((workers) => {
    const row = { workers };
    for (const task of ["vault", "control"]) {
      const times = results.filter((r) => r.task === task && r.workers === workers).map((r) => r.seconds);
      if (times.length) row[task] = { median: median(times), min: Math.min(...times), max: Math.max(...times) };
    }
    return row;
  });
}

/**
 * How many times faster the most workers were than one, and whether the run can be trusted.
 * If the control didn't speed up, a flat vault line proves nothing.
 */
export function judge(rows) {
  const speedup = (task) => rows[0][task].median / rows.at(-1)[task].median;
  const [vault, control] = [speedup("vault"), speedup("control")];
  return { vault, control, controlWorked: control >= 2, vaultFlat: vault < 1.25 };
}

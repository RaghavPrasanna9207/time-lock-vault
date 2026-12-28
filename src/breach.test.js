import assert from "node:assert/strict";
import { test } from "node:test";
import {
  attackVault, judge, median, runBreachTest, solveSeparatePuzzles, split, summarise, WORKER_COUNTS,
} from "./breach.js";
import { seal, squareRepeatedly } from "./vault.js";

const T = 5003; // not a multiple of 8, so the shares are uneven
const secret = new Uint8Array([4, 2]);
const vault = await seal(secret, T);

/** Fake workers that record how much they did and how many were busy at once. */
function pool(size) {
  const log = { busy: 0, mostBusy: 0, squarings: 0 };
  const workers = Array.from({ length: size }, () => async (value, count, N) => {
    log.mostBusy = Math.max(log.mostBusy, ++log.busy);
    await new Promise((resolve) => setTimeout(resolve, 1));
    log.squarings += count;
    log.busy--;
    return squareRepeatedly(value, count, N);
  });
  return { workers, log };
}

test("split gives whole shares that add up", () => {
  assert.deepEqual(split(10, 4), [2, 3, 2, 3]);
  assert.deepEqual(split(3, 8).reduce((x, y) => x + y), 3);
});

test("any number of workers opens the vault, one at a time", async () => {
  for (const count of WORKER_COUNTS) {
    const { workers, log } = pool(count);
    assert.deepEqual(await attackVault(workers, vault), secret);
    assert.deepEqual(log, { busy: 0, mostBusy: 1, squarings: T });
  }
});

test("the control does the same squarings with every worker busy", async () => {
  for (const count of WORKER_COUNTS) {
    const { workers, log } = pool(count);
    await solveSeparatePuzzles(workers, vault);
    assert.deepEqual(log, { busy: 0, mostBusy: count, squarings: T });
  }
});

test("runBreachTest times every combination in every round", async () => {
  const results = [];
  await runBreachTest(pool(8).workers, vault, 2, (result) => results.push(result));
  assert.equal(results.length, 2 * 2 * WORKER_COUNTS.length);
  assert.deepEqual(results.filter((r) => r.task === "vault").map((r) => r.workers), [1, 2, 4, 8, 8, 4, 2, 1]);
  assert.ok(results.every((r) => r.seconds > 0));
});

test("median handles odd and even counts", () => {
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

const timed = (task, seconds) => seconds.map((s, i) => ({ task, workers: WORKER_COUNTS[i], seconds: s }));

test("summarise groups runs and leaves out tasks with no results", () => {
  const rows = summarise([2, 6, 1].map((seconds) => ({ task: "vault", workers: 2, seconds })));
  assert.deepEqual(rows, [{ workers: 1 }, { workers: 2, vault: { median: 2, min: 1, max: 6 } }, { workers: 4 }, { workers: 8 }]);
});

test("judge distrusts a run whose control didn't speed up", () => {
  const flat = [2, 2, 2, 2];
  const falling = [2, 1, 0.5, 0.25];
  const verdict = (vaultTimes, controlTimes) =>
    judge(summarise([...timed("vault", vaultTimes), ...timed("control", controlTimes)]));
  assert.deepEqual(verdict(flat, falling), { vault: 1, control: 8, controlWorked: true, vaultFlat: true });
  assert.equal(verdict(flat, flat).controlWorked, false);
  assert.equal(verdict(falling, falling).vaultFlat, false);
});

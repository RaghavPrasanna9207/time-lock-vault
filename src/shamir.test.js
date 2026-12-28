import assert from "node:assert/strict";
import { test } from "node:test";
import { combineShares, openWithShares, splitKey } from "./shamir.js";
import { random, seal } from "./vault.js";

const key = random(32);
const shares = splitKey(key, 3, 5);
const secret = new Uint8Array([9]);
const vault = await seal(secret, Number.MAX_SAFE_INTEGER, key); // too long to solve

/** Every way to choose size items. */
const choose = (items, size) =>
  size === 0 ? [[]] : items.flatMap((item, i) => choose(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));

test("any 3 or more of 5 shares give the key", () => {
  const groups = [3, 4, 5].flatMap((size) => choose(shares, size));
  assert.equal(groups.length, 10 + 5 + 1);
  for (const group of groups) assert.deepEqual(combineShares(group.reverse().join("\n")), key);
});

test("fewer shares than needed fail, even if the threshold is edited", () => {
  for (const pair of choose(shares, 2)) {
    assert.throws(() => combineShares(pair.join("\n")), /needs 3 different shares, and you have entered 2/);
    assert.throws(() => combineShares(pair.map((s) => s.replace(/^3/, "2")).join("\n")), /don't open this vault/);
  }
  assert.throws(() => combineShares(`${shares[0]} ${shares[0]} ${shares[1]}`), /entered 2/);
  assert.throws(() => combineShares(""), /entered 0/);
});

test("one wrong digit anywhere in a share is caught", async () => {
  for (let i = 4; i < shares[2].length; i++) {
    const digit = (parseInt(shares[2][i], 16) ^ 1).toString(16);
    const altered = shares[2].slice(0, i) + digit + shares[2].slice(i + 1);
    await assert.rejects(openWithShares(vault, `${shares[0]} ${shares[1]} ${altered}`), /don't open this vault/);
  }
});

test("shares that don't belong are caught", async () => {
  const foreign = splitKey(random(32), 3, 5)[2];
  const otherThreshold = splitKey(key, 2, 5)[2];
  for (const bad of [foreign, otherThreshold, `${shares[2]} ${foreign}`]) {
    await assert.rejects(openWithShares(vault, `${shares[0]} ${shares[1]} ${bad}`), /don't open this vault/);
  }
  const otherVault = splitKey(random(32), 3, 5).slice(0, 3).join(" ");
  await assert.rejects(openWithShares(vault, otherVault), /don't open this vault/);
  for (const bad of [shares[2].slice(1), shares[2].slice(0, -1), shares[2].replace(/^3-3/, "3-0")]) {
    assert.throws(() => combineShares([shares[0], shares[1], bad].join("\n")), /isn't a complete share/);
  }
});

// Hand-computed: the line 7 + 5x passes through (1, 12) and (4, 27).
test("combineShares matches a hand-computed line", () => {
  const share = (x, y) => `2-${x}-${y.toString(16).padStart(131, "0")}`;
  assert.deepEqual([...combineShares(`${share(1, 12)} ${share(4, 27)}`)], [...Array(31).fill(0), 7]);
});

test("splitting twice gives different shares", () => {
  assert.notDeepEqual(splitKey(key, 3, 5), shares);
});

test("thresholds that make no sense are refused", () => {
  for (const [needed, total] of [[1, 5], [6, 5], [2, 100], [2.5, 5], [NaN, 5]]) {
    assert.throws(() => splitKey(key, needed, total), RangeError);
  }
});

test("shares open a real vault without solving it", async () => {
  assert.deepEqual(await openWithShares(vault, shares.slice(1, 4).join("\n")), secret);
  assert.ok(!JSON.stringify(vault).includes(Buffer.from(key).toString("hex")));
});

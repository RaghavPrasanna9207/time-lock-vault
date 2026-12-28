import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchVault, storeVault } from "./api.js";
import { pack, unpack } from "./payload.js";
import { measureSpeed, seal, solve, vaultId } from "./vault.js";

const T = 25_000;
const vault = await seal(new Uint8Array([1]), T);
const id = await vaultId(vault);
const reply = (body, status = 200) => {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status });
};

test("solve reports progress up to the last squaring", async () => {
  const steps = [];
  await solve(vault, (done, value) => steps.push([done, value.length]));
  assert.deepEqual(steps, [[10_000, 512], [20_000, 512], [T, 512]]);
});

test("measureSpeed ignores a burst shorter than half the window", (t) => {
  // 10 samples: 4 take 10 ms and 6 take 50 ms, which is 100,000 squarings a second.
  const durations = [50, 10, 10, 50, 50, 10, 50, 10, 50, 50];
  let now = 0;
  let calls = 0;
  t.mock.method(performance, "now", () => {
    // Call 0 sets the end. After that, odd calls start a sample and even calls finish it.
    if (calls > 0 && calls % 2 === 0) now += durations[calls / 2 - 1];
    calls++;
    return now;
  });
  assert.equal(measureSpeed(340), 100_000);
});

test("fetchVault returns only the vault that was asked for", async () => {
  reply(vault);
  assert.deepEqual(await fetchVault(id), vault);
  reply({ ...vault, t: 1 });
  await assert.rejects(fetchVault(id), /altered/);
  const malformed = { ...vault, t: "5" };
  reply(malformed);
  await assert.rejects(fetchVault(await vaultId(malformed)), /t must be/);
});

test("server failures give a clear message", async () => {
  reply({}, 404);
  await assert.rejects(fetchVault(id), /No vault has this ID/);
  reply({}, 502);
  await assert.rejects(fetchVault(id), /isn't responding/);
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  await assert.rejects(storeVault(vault), /isn't responding/);
  reply({}, 422);
  await assert.rejects(storeVault(vault), /refused the vault \(422\)/);
});

test("storeVault ignores the ID the server claims", async () => {
  reply({ id: "f".repeat(64) }, 201);
  assert.equal(await storeVault(vault), id);
});

test("messages and files survive packing", () => {
  const content = new Uint8Array([0, 255, 0, 7]);
  assert.deepEqual(unpack(pack("", content)), { name: "", content });
  assert.deepEqual(unpack(pack("résumé.pdf", content)), { name: "résumé.pdf", content });
});

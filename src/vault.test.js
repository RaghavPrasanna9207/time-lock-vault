import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { decrypt, seal, solve, vaultId } from "./vault.js";

// Above 2048, so that 2^T exceeds φ(N) and the shortcut has to reduce it.
const T = 5000;
const secret = new TextEncoder().encode("the documents are in locker 42");
const vault = await seal(secret, T);
const key = await solve(vault);

const flipBit = (hex, digit) =>
  hex.slice(0, digit) + (parseInt(hex[digit], 16) ^ 1).toString(16) + hex.slice(digit + 1);

// The key only unmasks correctly if seal's shortcut and solve's squarings give the same b.
test("solving recovers the payload", async () => {
  assert.deepEqual(await decrypt(vault, key), secret);
});

test("an empty payload round-trips", async () => {
  const empty = await seal(new Uint8Array(), 1);
  assert.equal((await decrypt(empty, await solve(empty))).length, 0);
});

test("one squaring too few or too many fails", async () => {
  for (const t of [T - 1, T + 1]) {
    const wrongKey = await solve({ ...vault, t });
    await assert.rejects(decrypt(vault, wrongKey), { name: "OperationError" });
  }
});

test("one flipped bit in any ciphertext, tag, or nonce digit fails", async () => {
  for (const field of ["ciphertext", "nonce"]) {
    for (let digit = 0; digit < vault[field].length; digit++) {
      const altered = { ...vault, [field]: flipBit(vault[field], digit) };
      await assert.rejects(decrypt(altered, key), { name: "OperationError" });
    }
  }
});

// Hand-computed: a = 2 and t = 3 give b = 2^8 = 256, hashed as 256 bytes with leading zeros.
test("solve matches a hand-computed vault", async () => {
  const b = Buffer.alloc(256);
  b.writeUInt16BE(256, 254);
  const mask = createHash("sha256").update(b).digest("hex");
  const handmade = { ...vault, a: "2".padStart(512, "0"), t: 3, Ck: mask };
  assert.deepEqual(await solve(handmade), new Uint8Array(32));
});

test("a vault holds only public fields", () => {
  assert.deepEqual(Object.keys(vault), ["N", "a", "t", "Ck", "nonce", "ciphertext"]);
  assert.ok(!JSON.stringify(vault).includes(Buffer.from(key).toString("hex")));
});

test("malformed vaults are rejected before solving", async () => {
  const bad = [
    { t: 0 }, { t: 1.5 }, { t: "5" }, { N: "0".repeat(512) }, { N: vault.N.slice(2) },
    { a: vault.N }, { a: "zz".repeat(256) }, { Ck: "" }, { nonce: undefined },
    { ciphertext: "abc" }, { ciphertext: undefined },
  ];
  for (const change of bad) {
    await assert.rejects(solve({ ...vault, ...change }), /Malformed vault|t must be/);
  }
  await assert.rejects(seal(secret, 0), /t must be/);
});

test("the vault ID changes when any field changes", async () => {
  const id = await vaultId(vault);
  assert.equal(await vaultId(JSON.parse(JSON.stringify(vault))), id);
  for (const field of Object.keys(vault)) {
    const value = field === "t" ? vault.t + 1 : flipBit(vault[field], 0);
    assert.notEqual(await vaultId({ ...vault, [field]: value }), id, field);
  }
});

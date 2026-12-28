// Shamir's Secret Sharing of a vault's AES key, for opening it early.
// Any `needed` shares give the key. Fewer reveal nothing about it.
// A share is text: "needed-x-y", where y is the polynomial's value at x in 131 hex digits.

import { decrypt, fromHex, modPow, random, toBigInt } from "./vault.js";

const P = 2n ** 521n - 1n;
const MISMATCH = "These shares don't open this vault. Check that each one is for this vault and copied exactly.";
const mod = (n) => ((n % P) + P) % P;

function randomElement() {
  let n;
  do n = toBigInt(random(66)) & P; while (n === P); // P is 521 one bits, so it is also the mask
  return n;
}

/** Splits a 32-byte key into total shares, any needed of which recover it. */
export function splitKey(key, needed, total) {
  if (!Number.isInteger(needed) || !Number.isInteger(total) || needed < 2 || needed > total || total > 99) {
    throw new RangeError("Between 2 and all of the shares must be needed, with at most 99 shares.");
  }
  const coefficients = [toBigInt(key), ...Array.from({ length: needed - 1 }, randomElement)];
  return Array.from({ length: total }, (_, i) => {
    const x = BigInt(i + 1);
    const y = coefficients.reduceRight((sum, c) => (sum * x + c) % P, 0n);
    return `${needed}-${x}-${y.toString(16).padStart(131, "0")}`;
  });
}

/**
 * Recovers the key from shares separated by spaces or new lines. It can't detect every wrong
 * share: a small error can give a key that is only slightly off. openWithShares catches those.
 */
export function combineShares(text) {
  const shares = [...new Set(text.toLowerCase().split(/\s+/).filter(Boolean))].map((share) => {
    const [, needed, x, y] = share.match(/^([1-9]\d?)-([1-9]\d?)-([0-9a-f]{131})$/) ?? [];
    if (!y) throw new Error("One of these isn't a complete share. Paste each share exactly as you received it.");
    return { needed: Number(needed), x: BigInt(x), y: BigInt("0x" + y) };
  });
  const needed = shares[0]?.needed ?? 2;
  if (shares.some((share) => share.needed !== needed)) throw new Error(MISMATCH);
  if (new Set(shares.map((share) => share.x)).size < shares.length) throw new Error(MISMATCH);
  if (shares.length < needed) {
    throw new Error(`This vault needs ${needed} different shares, and you have entered ${shares.length}.`);
  }

  // Lagrange interpolation at x = 0.
  let secret = 0n;
  for (const { x, y } of shares) {
    let top = 1n;
    let bottom = 1n;
    for (const other of shares) {
      if (other.x === x) continue;
      top = mod(top * other.x);
      bottom = mod(bottom * (other.x - x));
    }
    secret = mod(secret + y * top * modPow(bottom, P - 2n, P));
  }
  if (secret >> 256n) throw new Error(MISMATCH);
  return fromHex(secret.toString(16).padStart(64, "0"));
}

/** Decrypts a vault with shares instead of solving it. AES-GCM rejects any wrong key. */
export async function openWithShares(vault, text) {
  const key = combineShares(text);
  return decrypt(vault, key).catch(() => {
    throw new Error(MISMATCH);
  });
}

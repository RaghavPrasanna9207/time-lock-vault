// Rivest-Shamir-Wagner time-lock vault. Runs in browsers and Node, with no dependencies.
// A vault is { N, a, t, Ck, nonce, ciphertext }: t is a number, the rest are lowercase hex.
// ciphertext ends with the 16-byte GCM tag.
// ponytail: hex doubles the payload size, switch to base64 if large files matter

const { subtle } = crypto;
const N_BYTES = 256;

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
export const toBigInt = (bytes) => BigInt("0x" + toHex(bytes));
const numberToHex = (n) => n.toString(16).padStart(N_BYTES * 2, "0");
export const random = (length) => crypto.getRandomValues(new Uint8Array(length));

function fromBase64Url(text) {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return toBigInt(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function modPow(base, exponent, modulus) {
  let result = 1n;
  base %= modulus;
  for (; exponent > 0n; exponent >>= 1n) {
    if (exponent & 1n) result = (result * base) % modulus;
    base = (base * base) % modulus;
  }
  return result;
}

// XOR with SHA-256(b) is its own inverse, so this both masks and unmasks the AES key.
// b is hashed as 256 big-endian bytes, leading zeros included.
async function maskKey(key, b) {
  const mask = new Uint8Array(await subtle.digest("SHA-256", fromHex(numberToHex(b))));
  return key.map((byte, i) => byte ^ mask[i]);
}

const importKey = (key, usage) => subtle.importKey("raw", key, "AES-GCM", false, [usage]);

function checkSquarings(t) {
  if (!Number.isSafeInteger(t) || t < 1) throw new RangeError("t must be a positive integer");
}

/** Throws if a vault from the untrusted server is malformed. */
export function checkVault({ N, a, t, Ck, nonce, ciphertext }) {
  const isHex = (value, bytes) =>
    typeof value === "string" && value.length === bytes * 2 && /^[0-9a-f]*$/.test(value);
  checkSquarings(t);
  if (
    !isHex(N, N_BYTES) || !isHex(a, N_BYTES) || !isHex(Ck, 32) || !isHex(nonce, 12) ||
    !isHex(ciphertext, ciphertext?.length / 2) || ciphertext.length < 32 || ciphertext.length % 2 ||
    parseInt(N[0], 16) < 8 || a >= N
  ) {
    throw new TypeError("Malformed vault");
  }
}

async function generatePrimes() {
  const { privateKey } = await subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: N_BYTES * 8,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );
  const { p, q } = await subtle.exportKey("jwk", privateKey);
  return [fromBase64Url(p), fromBase64Url(q)];
}

/**
 * Encrypts plaintext (Uint8Array) so that opening it takes t sequential squarings.
 * Pass a key only to split it into shares as well. Never use one key for two vaults.
 */
export async function seal(plaintext, t, key = random(32)) {
  checkSquarings(t);
  const [p, q] = await generatePrimes();
  const N = p * q;
  const phi = (p - 1n) * (q - 1n);

  let a;
  do a = toBigInt(random(N_BYTES)); while (a < 2n || a > N - 2n);
  const b = modPow(a, modPow(2n, BigInt(t), phi), N);

  const nonce = random(12);
  const encrypted = await subtle.encrypt(
    { name: "AES-GCM", iv: nonce }, await importKey(key, "encrypt"), plaintext,
  );
  return {
    N: numberToHex(N),
    a: numberToHex(a),
    t,
    Ck: toHex(await maskKey(key, b)),
    nonce: toHex(nonce),
    ciphertext: toHex(new Uint8Array(encrypted)),
  };
}

/** Squares value (a BigInt) modulo N, count times in a row. */
export function squareRepeatedly(value, count, N, onProgress) {
  for (let done = 1; done <= count; done++) {
    value = (value * value) % N;
    if (onProgress && (done % 10_000 === 0 || done === count)) onProgress(done, numberToHex(value));
  }
  return value;
}

/** The puzzle's numbers as BigInts. */
export const puzzle = (vault) => ({ N: BigInt("0x" + vault.N), a: BigInt("0x" + vault.a) });

/** Turns the puzzle's answer b into the AES key. */
export const unmaskKey = (vault, b) => maskKey(fromHex(vault.Ck), b);

/**
 * Does the t squarings and returns the AES key. Blocks its thread, so call it in a worker.
 * onProgress gets the squarings done so far and the current value as hex.
 */
export async function solve(vault, onProgress) {
  checkVault(vault);
  const { N, a } = puzzle(vault);
  return unmaskKey(vault, squareRepeatedly(a, vault.t, N, onProgress));
}

/**
 * Squarings per second on this machine. Blocks its thread for the given time.
 * Laptops triple their speed in bursts of about 2 s, so this takes the median of short samples
 * over a longer window. A single short reading once made a 20 s vault take 54 s.
 */
export function measureSpeed(ms = 5000) {
  const modulus = random(N_BYTES);
  modulus[0] |= 0x80;
  modulus[N_BYTES - 1] |= 1;
  const N = toBigInt(modulus);
  let b = toBigInt(random(N_BYTES));
  const rates = [];
  const end = performance.now() + ms;
  let start;
  while ((start = performance.now()) < end) {
    for (let i = 0; i < 5000; i++) b = (b * b) % N;
    rates.push(5_000_000 / (performance.now() - start));
  }
  return rates.sort((x, y) => x - y)[rates.length >> 1];
}

/** Returns the plaintext, or rejects if the key is wrong or the vault was altered. */
export async function decrypt(vault, key) {
  checkVault(vault);
  const plaintext = await subtle.decrypt(
    { name: "AES-GCM", iv: fromHex(vault.nonce) },
    await importKey(key, "decrypt"),
    fromHex(vault.ciphertext),
  );
  return new Uint8Array(plaintext);
}

/** SHA-256 over every field. Compare it with the ID you asked for before solving. */
export async function vaultId({ N, a, t, Ck, nonce, ciphertext }) {
  const fields = JSON.stringify([N, a, t, Ck, nonce, ciphertext]);
  return toHex(new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(fields))));
}

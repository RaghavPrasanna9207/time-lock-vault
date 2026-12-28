import { measureSpeed, solve } from "./vault.js";

onmessage = async ({ data: vault }) => {
  try {
    if (!vault) return postMessage({ result: measureSpeed() });
    postMessage({ result: await solve(vault, (done, value) => postMessage({ done, value })) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};

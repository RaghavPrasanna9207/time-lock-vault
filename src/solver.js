/** Solves a vault in a worker, or measures this machine's speed if vault is null. */
export function runSolver(vault, onProgress) {
  const worker = new Worker(new URL("./solver.worker.js", import.meta.url), { type: "module" });
  const result = new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if ("done" in data) return onProgress(data);
      worker.terminate();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = () => reject(new Error("The solver could not start. Reload the page."));
  });
  worker.postMessage(vault);
  return { result, stop: () => worker.terminate() };
}

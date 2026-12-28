/** Starts Web Workers for the breach test. Each entry in squarers is one worker. */
export function startWorkers(size) {
  const workers = Array.from({ length: size }, () =>
    new Worker(new URL("./breach.worker.js", import.meta.url), { type: "module" }));
  const squarers = workers.map((worker) => (value, count, N) =>
    new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = () => reject(new Error("A worker could not start. Reload the page."));
      worker.postMessage({ value, count, N });
    }));
  return { squarers, stop: () => workers.forEach((worker) => worker.terminate()) };
}

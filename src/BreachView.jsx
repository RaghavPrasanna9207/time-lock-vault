import { useEffect, useRef, useState } from "react";
import { judge, runBreachTest, summarise, WORKER_COUNTS } from "./breach.js";
import { startWorkers } from "./breach-workers.js";
import BreachChart, { formatSeconds } from "./BreachChart.jsx";
import Layout, { ErrorMessage } from "./Layout.jsx";
import { puzzle, seal } from "./vault.js";

const ROUNDS = 3;
const SECONDS_PER_RUN = 2; // with one worker
const TOTAL_RUNS = ROUNDS * WORKER_COUNTS.length * 2;
const WARM_UP = 20_000; // squarings, so the first timed run isn't slowed by compilation
const MOST_WORKERS = WORKER_COUNTS.at(-1);

function Verdict({ rows }) {
  const { control, controlWorked, vaultFlat } = judge(rows);
  if (!controlWorked) {
    return (
      <ErrorMessage>
        The separate puzzles barely sped up, so this run can't show anything about the vault. Close other programs and
        run it again.
      </ErrorMessage>
    );
  }
  const [one, most] = [rows[0], rows.at(-1)];
  return (
    <>
      <p className="text-lg">
        The vault took {formatSeconds(one.vault.median)} with 1 worker and {formatSeconds(most.vault.median)} with{" "}
        {MOST_WORKERS}. The same workers finished the separate puzzles {control.toFixed(1)} times faster.
      </p>
      {!vaultFlat && (
        <ErrorMessage>
          The vault's steps can't run in parallel, so its time dropped because this computer changed speed during the
          test. Run it again.
        </ErrorMessage>
      )}
    </>
  );
}

function ResultTable({ rows }) {
  const cell = (times) => times && (
    <>{formatSeconds(times.median)} <span className="block text-sm">{times.min.toFixed(2)} to {times.max.toFixed(2)}</span></>
  );
  return (
    <table className="w-full text-left tabular-nums">
      <caption className="pb-3 text-left">Median of {ROUNDS} runs, with the fastest and slowest below</caption>
      <thead>
        <tr className="border-b border-tumbler">
          {["Workers", "One vault", "8 separate puzzles"].map((name) => <th key={name} scope="col" className="py-2 pr-3 font-semibold">{name}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.workers} className="border-b border-tumbler align-top">
            <th scope="row" className="py-2 font-normal">{row.workers}</th>
            <td className="py-2 pr-3">{cell(row.vault)}</td>
            <td className="py-2">{cell(row.control)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function BreachView({ speed }) {
  const [results, setResults] = useState([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);

  async function run() {
    setResults([]);
    setError("");
    setRunning(true);
    const pool = startWorkers(MOST_WORKERS);
    stop.current = pool.stop;
    try {
      const vault = await seal(new Uint8Array(), Math.round(speed * SECONDS_PER_RUN));
      const { a, N } = puzzle(vault);
      await Promise.all(pool.squarers.map((square) => square(a, WARM_UP, N)));
      await runBreachTest(pool.squarers, vault, ROUNDS, (result) => setResults((all) => [...all, result]));
    } catch (error) {
      setError(error.message);
    }
    pool.stop();
    setRunning(false);
  }

  const rows = summarise(results);
  const finished = results.length === TOTAL_RUNS;
  const cores = navigator.hardwareConcurrency;
  return (
    <Layout title="Do more workers open a vault sooner?" panel={
      <section className="flex flex-col gap-6 rounded-3xl bg-enamel p-6 text-plate sm:p-8">
        <BreachChart rows={rows} />
        {results.length > 0 && <ResultTable rows={rows} />}
      </section>
    }>
      {finished && <Verdict rows={rows} />}
      <p className="text-lg">
        This seals a test vault and shares its squarings between 1, 2, 4 and 8 workers. Each worker has to wait for the
        previous one's answer.
      </p>
      <p className="text-lg">
        For comparison, the same workers do the same number of squarings split into 8 separate puzzles, which don't
        wait for each other.
      </p>
      {cores < MOST_WORKERS && (
        <p className="text-lg">This computer reports {cores} cores, so the separate puzzles stop speeding up after {cores} workers.</p>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {running ? (
        <label className="flex flex-col gap-2 text-lg tabular-nums">
          Run {Math.min(results.length + 1, TOTAL_RUNS)} of {TOTAL_RUNS}
          <progress max={TOTAL_RUNS} value={results.length} />
        </label>
      ) : (
        <button className="button self-start" disabled={!speed} onClick={run}>
          {!speed ? "Measuring speed" : finished ? "Run again" : "Run breach test"}
        </button>
      )}
      {!running && !finished && <p>Takes about 35 seconds. Close other programs for a steadier result.</p>}
    </Layout>
  );
}

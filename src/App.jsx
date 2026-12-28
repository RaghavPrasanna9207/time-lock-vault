import { useEffect, useRef, useState } from "react";
import { fetchVault, storeVault } from "./api.js";
import BitPanel from "./BitPanel.jsx";
import { MAX_PAYLOAD, pack, unpack } from "./payload.js";
import { runSolver } from "./solver.js";
import { decrypt, seal } from "./vault.js";

const UNITS = [["year", 31_536_000], ["day", 86_400], ["hour", 3600], ["minute", 60], ["second", 1]];

function formatDuration(seconds) {
  const [unit, size] = UNITS.find(([, size]) => seconds >= size) ?? UNITS.at(-1);
  return new Intl.NumberFormat("en", {
    style: "unit", unit, unitDisplay: "long", maximumFractionDigits: unit === "second" ? 0 : 1,
  }).format(seconds / size);
}

const formatCount = (n) => Math.round(n).toLocaleString("en");
const vaultLink = (id) => `${location.origin}${location.pathname}#${id}`;

function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const update = () => setHash(location.hash.slice(1));
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return hash;
}

function ErrorMessage({ children }) {
  return <p role="alert" className="text-lg text-oxide">{children}</p>;
}

function Layout({ title, panel, children }) {
  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 sm:px-8 lg:grid-cols-2 lg:gap-16">
      <div className="flex flex-col gap-7">
        <h1 className="text-4xl leading-tight font-semibold text-balance sm:text-5xl">{title}</h1>
        {children}
      </div>
      <div>{panel}</div>
    </main>
  );
}

function SealView({ speed }) {
  const [kind, setKind] = useState("message");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState(null);
  const [seconds, setSeconds] = useState("20");
  const [sealing, setSealing] = useState(false);
  const [sealed, setSealed] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSealing(true);
    try {
      const payload = kind === "message"
        ? pack("", new TextEncoder().encode(message))
        : pack(file.name, new Uint8Array(await file.arrayBuffer()));
      if (payload.length > MAX_PAYLOAD) throw new Error("This is over the 1 MiB limit. Choose something smaller.");
      const vault = await seal(payload, Math.max(1, Math.round(seconds * speed)));
      setSealed({ id: await storeVault(vault), vault });
      setMessage("");
      setFile(null);
    } catch (error) {
      setError(error.message);
    }
    setSealing(false);
  }

  if (sealed) {
    return (
      <Layout title="Vault sealed" panel={
        <BitPanel value={sealed.vault.a}>
          <p>This is the starting number. Opening the vault means squaring it {formatCount(sealed.vault.t)} times.</p>
        </BitPanel>
      }>
        <p className="text-lg">
          Keep this link, because nothing else can find the vault. The server has only the locked copy.
        </p>
        <input className="field" readOnly aria-label="Vault link" value={vaultLink(sealed.id)} onFocus={(e) => e.target.select()} />
        <div className="flex flex-wrap gap-3">
          <button className="button" onClick={() => navigator.clipboard.writeText(vaultLink(sealed.id)).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy link"}
          </button>
          <a className="button-quiet" href={`#${sealed.id}`}>Open this vault</a>
          <button className="button-quiet" onClick={() => { setSealed(null); setCopied(false); }}>Seal another</button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title={`Lock a secret behind ${formatDuration(Number(seconds) || 0)} of arithmetic`} panel={
      <BitPanel>
        <p>
          Sealing fills this grid with a random 2,048-bit number. Opening the vault means squaring that
          number over and over, and no step can start before the last one ends.
        </p>
      </BitPanel>
    }>
      <form className="flex flex-col gap-6" onSubmit={submit}>
        <fieldset className="flex gap-6 text-lg">
          <legend className="mb-2">What are you sealing?</legend>
          {["message", "file"].map((option) => (
            <label key={option} className="flex items-center gap-2">
              <input type="radio" name="kind" className="size-5 accent-enamel" checked={kind === option} onChange={() => setKind(option)} />
              {option === "message" ? "A message" : "A file"}
            </label>
          ))}
        </fieldset>
        {kind === "message" ? (
          <label className="flex flex-col gap-2 text-lg">
            Message
            <textarea className="field" rows={3} required value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
        ) : (
          <label className="flex flex-col gap-2 text-lg">
            File, up to 1 MiB
            <input className="field" type="file" required onChange={(e) => setFile(e.target.files[0])} />
          </label>
        )}
        <label className="flex flex-col gap-2 text-lg">
          Seconds to open
          <input className="field max-w-40 tabular-nums" type="number" min="1" max="3600" required value={seconds} onChange={(e) => setSeconds(e.target.value)} />
          <span className="text-base">
            {speed
              ? `This computer does about ${formatCount(speed)} squarings a second. Its speed varies, so expect some drift. A faster computer will open the vault sooner.`
              : "Measuring this computer's speed, which takes 5 seconds."}
          </span>
        </label>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <button className="button self-start" disabled={!speed || sealing}>{sealing ? "Sealing" : "Seal vault"}</button>
      </form>
    </Layout>
  );
}

function FindView() {
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    const id = new FormData(event.target).get("link").toLowerCase().match(/[0-9a-f]{64}/)?.[0];
    if (id) location.hash = id;
    else setError("That isn't a vault link. Paste the whole link you were given.");
  }
  return (
    <Layout title="Open a vault" panel={<BitPanel><p>The vault's number appears here once it's found.</p></BitPanel>}>
      <form className="flex flex-col gap-6" onSubmit={submit}>
        <label className="flex flex-col gap-2 text-lg">
          Vault link
          <input className="field" name="link" required autoComplete="off" />
        </label>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <button className="button self-start">Find vault</button>
      </form>
    </Layout>
  );
}

function Opened({ name, content }) {
  const [url] = useState(() => URL.createObjectURL(new Blob([content])));
  if (name) return <a className="button self-start" href={url} download={name}>Download {name}</a>;
  return (
    <p className="rounded-md bg-plate p-5 text-xl wrap-anywhere whitespace-pre-wrap">
      {new TextDecoder().decode(content)}
    </p>
  );
}

function OpenView({ id, speed }) {
  const [vault, setVault] = useState(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(null); // { done, value, seconds } while solving
  const [opened, setOpened] = useState(null);
  const stop = useRef(() => {});

  useEffect(() => {
    let current = true;
    fetchVault(id).then((vault) => current && setVault(vault), (error) => current && setError(error.message));
    return () => { current = false; stop.current(); };
  }, [id]);

  async function start() {
    const began = performance.now();
    const elapsed = () => (performance.now() - began) / 1000;
    setProgress({ done: 0, value: vault.a, seconds: 0 });
    const solver = runSolver(vault, ({ done, value }) => setProgress({ done, value, seconds: elapsed() }));
    stop.current = solver.stop;
    try {
      const key = await solver.result;
      const seconds = elapsed();
      const payload = await decrypt(vault, key).catch(() => {
        throw new Error("The puzzle is solved, but the contents were altered and can't be decrypted.");
      });
      setOpened({ ...unpack(payload), seconds });
    } catch (error) {
      setError(error.message);
    }
  }

  function cancel() {
    stop.current();
    setProgress(null);
  }

  const solving = progress && !opened && !error;
  const title = opened ? "Vault open" : solving ? "Opening the vault" : "Open a vault";
  return (
    <Layout title={title} panel={
      <BitPanel value={progress?.value ?? vault?.a} busy={Boolean(solving)}>
        {progress ? (
          <div className="flex flex-col gap-3 tabular-nums">
            <progress max={vault.t} value={progress.done} aria-label="Squarings done" />
            <p>{formatCount(progress.done)} of {formatCount(vault.t)} squarings</p>
          </div>
        ) : (
          <p>{vault ? "This is the starting number." : "The vault's number appears here once it's found."}</p>
        )}
      </BitPanel>
    }>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {!vault && !error && <p className="text-lg">Fetching the vault.</p>}
      {vault && !progress && !error && (
        <>
          <p className="text-lg">
            This takes {formatCount(vault.t)} squarings in a row
            {speed ? `, about ${formatDuration(vault.t / speed)} on this computer` : ""}. The count starts when
            you do, and stopping loses the progress.
          </p>
          <button className="button self-start" onClick={start}>Start opening</button>
        </>
      )}
      {solving && (
        <>
          <p className="text-lg tabular-nums">
            {progress.done
              ? `About ${formatDuration((progress.seconds * (vault.t - progress.done)) / progress.done)} left. Keep this tab open.`
              : "Starting."}
          </p>
          <button className="button-quiet self-start" onClick={cancel}>Stop</button>
        </>
      )}
      {opened && (
        <>
          <Opened {...opened} />
          <p className="text-lg">Opened after {opened.seconds.toFixed(1)} seconds of squaring.</p>
        </>
      )}
    </Layout>
  );
}

export default function App() {
  const hash = useHash();
  const [speed, setSpeed] = useState(null);

  useEffect(() => {
    const solver = runSolver(null);
    solver.result.then(setSpeed);
    return solver.stop;
  }, []);

  const linkStyle = (active) => `py-1 border-b-3 ${active ? "border-enamel" : "border-transparent hover:border-enamel/40"}`;
  return (
    <>
      <header className="mx-auto flex max-w-6xl flex-wrap items-baseline justify-between gap-x-8 gap-y-3 px-5 py-8 text-lg sm:px-8">
        <span className="font-semibold">Time-Lock Vault</span>
        <nav className="flex gap-6">
          <a href="#" className={linkStyle(!hash)} aria-current={hash ? undefined : "page"}>Seal</a>
          <a href="#open" className={linkStyle(hash)} aria-current={hash ? "page" : undefined}>Open</a>
        </nav>
      </header>
      {!hash ? <SealView speed={speed} />
        : /^[0-9a-f]{64}$/.test(hash) ? <OpenView key={hash} id={hash} speed={speed} />
        : <FindView />}
    </>
  );
}

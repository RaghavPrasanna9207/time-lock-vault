import { useState } from "react";
import { WORKER_COUNTS } from "./breach.js";

const SERIES = [
  { task: "vault", name: "One vault", colour: "var(--color-chain)", labelGap: 14 },
  { task: "control", name: "8 separate puzzles", colour: "var(--color-batch)", labelGap: 36 },
];
const [WIDTH, HEIGHT, LEFT, TOP, RIGHT, BOTTOM] = [480, 300, 44, 28, 460, 244];
const BAND = (RIGHT - LEFT) / WORKER_COUNTS.length;
const x = (i) => LEFT + BAND * (i + 0.5);

export const formatSeconds = (seconds) => `${seconds.toFixed(2)} s`;

/** Median seconds against worker count. rows comes from summarise. */
export default function BreachChart({ rows }) {
  const [active, setActive] = useState(null);
  const largest = Math.max(2, ...rows.flatMap((row) => SERIES.map(({ task }) => row[task]?.median ?? 0)));
  const step = [0.5, 1, 2, 5, 10].find((size) => largest / size <= 5) ?? 30;
  const top = Math.ceil(largest / step) * step;
  const y = (seconds) => BOTTOM - (seconds / top) * (BOTTOM - TOP);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const hovered = active !== null && rows[active].vault ? rows[active] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full fill-plate text-[15px] tabular-nums" role="group" aria-label="Seconds to finish, by number of workers">
        <text x={0} y={12}>Seconds</text>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={RIGHT} y1={y(tick)} y2={y(tick)} className="stroke-tumbler" />
            <text x={LEFT - 8} y={y(tick) + 5} textAnchor="end">{tick}</text>
          </g>
        ))}
        {WORKER_COUNTS.map((count, i) => (
          <text key={count} x={x(i)} y={BOTTOM + 22} textAnchor="middle">{count}</text>
        ))}
        <text x={(LEFT + RIGHT) / 2} y={HEIGHT - 8} textAnchor="middle">Workers</text>
        {hovered && <line x1={x(active)} x2={x(active)} y1={TOP} y2={BOTTOM} className="stroke-plate/60" />}
        {SERIES.map(({ task, name, colour, labelGap }) => {
          const points = rows.flatMap((row, i) => (row[task] ? [[x(i), y(row[task].median)]] : []));
          const end = rows.at(-1)[task] && points.at(-1);
          return (
            <g key={task}>
              <polyline points={points.join(" ")} fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {points.map(([px, py]) => (
                <circle key={px} cx={px} cy={py} r={5} fill={colour} className="stroke-enamel" strokeWidth={2} />
              ))}
              {end && (
                <text x={RIGHT} y={end[1] - labelGap} textAnchor="end" className="stroke-enamel [paint-order:stroke]" strokeWidth={5}>{name}</text>
              )}
            </g>
          );
        })}
        {rows.map((row, i) => row.vault && row.control && (
          <rect
            key={row.workers} x={x(i) - BAND / 2} y={TOP} width={BAND} height={BOTTOM - TOP} fill="transparent" tabIndex={0} role="img"
            aria-label={`${row.workers} workers: ${SERIES.map(({ task, name }) => `${name} ${formatSeconds(row[task].median)}`).join(", ")}`}
            onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          />
        ))}
      </svg>
      {hovered && (
        <div
          className="pointer-events-none absolute top-1/3 hidden rounded-md bg-plate px-3 py-2 text-ink sm:block"
          style={active < 2 ? { left: `${((x(active) + 12) / WIDTH) * 100}%` } : { right: `${(1 - (x(active) - 12) / WIDTH) * 100}%` }}
        >
          {SERIES.map(({ task, name, colour }) => hovered[task] && (
            <p key={task} className="flex items-center gap-2 whitespace-nowrap">
              <span className="h-0.5 w-4" style={{ background: colour }} />
              <strong>{formatSeconds(hovered[task].median)}</strong> {name}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

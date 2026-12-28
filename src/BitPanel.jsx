import { useEffect, useRef } from "react";

const COLUMNS = 64;
const CELL = 8;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Draws a 2048-bit hex value as a 64 by 32 grid, brass for 1 and dark for 0. */
export default function BitPanel({ value, busy, children }) {
  const canvas = useRef(null);

  useEffect(() => {
    if (busy && calm) return;
    const context = canvas.current.getContext("2d");
    const style = getComputedStyle(document.documentElement);
    const colours = ["--color-tumbler", "--color-brass"].map((name) => style.getPropertyValue(name));
    context.clearRect(0, 0, canvas.current.width, canvas.current.height);
    for (let i = 0; i < 2048; i++) {
      const digit = value ? parseInt(value[i >> 2], 16) : 0;
      context.fillStyle = colours[(digit >> (3 - (i % 4))) & 1];
      context.fillRect((i % COLUMNS) * CELL + 1, Math.floor(i / COLUMNS) * CELL + 1, CELL - 2, CELL - 2);
    }
  }, [value, busy]);

  return (
    <section className="flex flex-col gap-6 rounded-3xl bg-enamel p-6 text-plate sm:p-8">
      <canvas
        ref={canvas} width={COLUMNS * CELL} height={32 * CELL} className="w-full" role="img"
        aria-label="The 2,048-bit number in this vault's puzzle, drawn as a grid of bits"
      />
      {children}
    </section>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Barras de la gráfica: posición, altura y si llevan cara. Van subiendo hacia la derecha. */
const BARS = [
  { x: 35, height: 130, face: false },
  { x: 180, height: 235, face: true },
  { x: 325, height: 175, face: false },
  { x: 470, height: 250, face: false },
  { x: 615, height: 220, face: false },
  { x: 760, height: 330, face: false },
  { x: 905, height: 285, face: true },
  { x: 1050, height: 420, face: true },
] as const;
const BAR_WIDTH = 110;
const HEIGHT = 630;
const FILLS = ["fill-brand-300 dark:fill-brand-800", "fill-brand-400 dark:fill-brand-700"];

/** Fondo del hueco propio: una gráfica de barras con cara y, encima, lo que se le pase (el logo). Decorativo. */
export function ShareArt({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid aspect-[1200/630] place-items-center overflow-hidden bg-linear-to-br from-brand-50 to-brand-200 dark:from-surface-2 dark:to-brand-950",
        className,
      )}
    >
      <svg viewBox={`0 0 1200 ${HEIGHT}`} preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full">
        {BARS.map(({ x, height, face }, i) => {
          const top = HEIGHT - height;
          const center = x + BAR_WIDTH / 2;
          return (
            <g
              key={x}
              className="transition-transform duration-300 ease-out-expo group-hover:-translate-y-4 motion-reduce:transform-none"
              style={{ transitionDelay: `${i * 30}ms` }}
            >
              {/* Más larga que el lienzo: al subir no deja ver el borde de abajo. */}
              <rect x={x} y={top} width={BAR_WIDTH} height={height + 60} rx={34} className={FILLS[i % 2]} />
              {face && (
                <g className="fill-brand-950 stroke-brand-950 dark:fill-brand-100 dark:stroke-brand-100">
                  <circle cx={center - 20} cy={top + 52} r={8} stroke="none" />
                  <circle cx={center + 20} cy={top + 52} r={8} stroke="none" />
                  <path d={`M${center - 17},${top + 76}q17,20 34,0`} fill="none" strokeWidth={8} strokeLinecap="round" />
                </g>
              )}
            </g>
          );
        })}
        <path
          d="M-20,455C120,450 150,300 290,330S470,300 610,270S800,190 905,215S1040,110 1105,95"
          fill="none"
          strokeWidth={14}
          strokeLinecap="round"
          className="stroke-brand-700 dark:stroke-brand-400"
        />
        <circle cx={1105} cy={95} r={24} strokeWidth={12} className="fill-white stroke-brand-700 dark:fill-brand-950 dark:stroke-brand-400" />
      </svg>
      <span className="relative grid h-[46%] w-[40%] place-items-center rounded-[18%/30%] bg-white shadow-e3">{children}</span>
    </span>
  );
}

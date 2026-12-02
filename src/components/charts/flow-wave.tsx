"use client";

import { cn } from "@/lib/cn";

export interface FlowWaveProps {
  className?: string;
  /** Amplitud de 0 (plano) a 1 (oleaje marcado). */
  intensity?: number;
  /** "light": ondas blancas para colocar sobre fondos de color (p. ej. el degradado de marca). */
  tone?: "brand" | "success" | "danger" | "light";
}

const TONES: Record<NonNullable<FlowWaveProps["tone"]>, [string, string, string]> = {
  brand: ["var(--brand-300)", "var(--brand-500)", "var(--brand-700)"],
  success: ["#6ee7b7", "#10b981", "#047857"],
  danger: ["#fda4af", "#f43f5e", "#be123c"],
  light: ["#ffffff", "#ffffff", "#ffffff"],
};

/** Cada capa: longitud de onda (divisor de 1440 para que encaje), altura base, opacidad y velocidad. */
const LAYERS = [
  { wavelength: 720, base: 150, amp: 34, opacity: 0.35, speed: "animate-wave-slow" },
  { wavelength: 480, base: 190, amp: 26, opacity: 0.3, speed: "animate-wave-mid" },
  { wavelength: 360, base: 230, amp: 20, opacity: 0.4, speed: "animate-wave-fast" },
] as const;

const PERIOD = 1440;
const H = 320;

/** Onda periódica de 2 × 1440 unidades: al desplazar −50 % el inicio coincide con el final. */
function wavePath(wavelength: number, base: number, amp: number): string {
  const q = wavelength / 4;
  let d = `M0,${base}Q${q},${base - amp} ${wavelength / 2},${base}`;
  for (let x = wavelength; x <= PERIOD * 2; x += wavelength / 2) d += `T${x},${base}`;
  return `${d}V${H}H0Z`;
}

/** Clase de posición sin variante (`absolute`, `!fixed`…); con variante (`sm:absolute`) ya gana a `relative`. */
const POSITION_CLASS = /(?:^|\s)!?(?:static|fixed|absolute|relative|sticky)!?(?=\s|$)/;

/**
 * `relative` solo si quien llama no fija ya la posición: sin tailwind-merge, `relative` y
 * `absolute` juntos se resuelven por el orden del CSS generado (ganaba `relative`).
 */
export function flowWaveClasses(className?: string): string {
  return cn("pointer-events-none overflow-hidden", !POSITION_CLASS.test(className ?? "") && "relative", className);
}

/** Fondo decorativo de "río": tres ondas translúcidas que derivan a distinta velocidad. */
export function FlowWave({ className, intensity = 0.6, tone = "brand" }: FlowWaveProps) {
  const k = Math.min(1, Math.max(0, intensity));
  const colors = TONES[tone];
  return (
    <div aria-hidden className={flowWaveClasses(className)}>
      {LAYERS.map((layer, i) => (
        <div key={layer.wavelength} className={cn("absolute inset-y-0 left-0 w-[200%] will-change-transform", layer.speed)}>
          <svg
            viewBox={`0 0 ${PERIOD * 2} ${H}`}
            preserveAspectRatio="none"
            className="block h-full w-full"
          >
            <path d={wavePath(layer.wavelength, layer.base, layer.amp * k)} fill={colors[i]} fillOpacity={layer.opacity} />
          </svg>
        </div>
      ))}
    </div>
  );
}

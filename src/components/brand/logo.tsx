import { useId } from "react";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";

/** Símbolo de Caudal: dos corrientes dentro de una forma orgánica con el degradado de marca. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden
      className={cn("shrink-0", className)}
    >
      <defs>
        <linearGradient id={id} x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse">
          <stop stopColor="#22d3ee" />
          <stop offset="0.55" stopColor="#00b4d8" />
          <stop offset="1" stopColor="#0077b6" />
        </linearGradient>
      </defs>
      <path
        d="M20 1.5c7.4 0 12.6 1.3 15.4 4.1S39.500 12.600 39.500 20s-1.300 11.600-4.100 14.400S27.400 38.500 20 38.500 7.400 37.200 4.600 34.400.5 27.400.5 20 1.800 8.400 4.600 5.600 12.600 1.500 20 1.500Z"
        fill={`url(#${id})`}
      />
      <path
        d="M9.500 16.200c3.500-3.200 7-3.200 10.500 0s7 3.200 10.500 0"
        stroke="#fff"
        strokeWidth="3.200"
        strokeLinecap="round"
      />
      <path
        d="M9.500 24.400c3.500-3.200 7-3.200 10.500 0s7 3.200 10.500 0"
        stroke="#fff"
        strokeOpacity="0.68"
        strokeWidth="3.200"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Símbolo + nombre. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      <span
        className="font-display font-extrabold tracking-[-0.04em] text-fg"
        style={{ fontSize: Math.round(size * 0.69) }}
      >
        {site.name}
      </span>
    </span>
  );
}

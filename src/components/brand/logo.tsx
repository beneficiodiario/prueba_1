import { cn } from "@/lib/cn";
import { site } from "@/lib/site";

/** Símbolo "bd" de BeneficioDiario (el mismo fichero que usa beneficiodiario.com). */
export const LOGO_SRC = "/brand/logo-bd.png";

export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fichero propio y pequeño: sin optimizador
    <img
      src={LOGO_SRC}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className={cn("shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Símbolo + nombre en dos tonos, como la cabecera de BeneficioDiario. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  const [first, second] = site.nameParts;
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      <span
        className="font-display font-bold tracking-[-0.02em] text-fg"
        style={{ fontSize: Math.round(size * 0.62) }}
      >
        {first}
        <span className="text-brand-fg">{second}</span>
      </span>
    </span>
  );
}

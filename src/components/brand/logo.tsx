import { cn } from "@/lib/cn";
import { site } from "@/lib/site";
import { LETTERS, WORD_BOX } from "./velora-geometry";

/** Icono de Velora (símbolo sobre el fondo de marca: se lee igual en claro y en oscuro). */
export const LOGO_SRC = "/brand/velora-icon.svg";
/** Símbolo "bd" de BeneficioDiario, el titular, a 128 px: se muestra pequeño (el original es logo-bd.png). */
export const OWNER_LOGO_SRC = "/brand/logo-bd-mini.webp";

interface MarkProps {
  size?: number;
  className?: string;
}

function Mark({ src, size = 32, className }: MarkProps & { src: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fichero propio y pequeño: sin optimizador
    <img
      src={src}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className={cn("shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}

export function LogoMark(props: MarkProps) {
  return <Mark src={LOGO_SRC} {...props} />;
}

/** Para firmar como BeneficioDiario (derechos, contacto), no como la app. */
export function OwnerMark(props: MarkProps) {
  return <Mark src={OWNER_LOGO_SRC} {...props} />;
}

/** El nombre dibujado, en el color del texto. `height` es la altura de las letras. */
export function Wordmark({ height = 14, className }: { height?: number; className?: string }) {
  const [, , w, h] = WORD_BOX;
  return (
    <svg
      role="img"
      aria-label={site.name}
      viewBox={WORD_BOX.join(" ")}
      width={Math.round((height * w) / h)}
      height={height}
      fill="currentColor"
      fillRule="evenodd"
      className={cn("shrink-0", className)}
    >
      {LETTERS.map(({ id, d }) => (
        <path key={id} d={d} />
      ))}
    </svg>
  );
}

/** Icono + nombre. */
export function Logo({ size = 32, className }: MarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-fg", className)}>
      <LogoMark size={size} />
      <Wordmark height={Math.round(size * 0.44)} />
    </span>
  );
}

import { Children, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

export interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  /** Renderiza un `<Link>`. Tiene prioridad sobre `onClick`. */
  href?: string;
  /** Renderiza un `<button>` (solo desde componentes cliente). */
  onClick?: () => void;
  /** Muestra un chevron al final (útil en filas de navegación). */
  chevron?: boolean;
  className?: string;
}

/** Fila de lista de 60 px mínimo: icono, título/subtítulo y valor a la derecha. */
export function ListRow({ leading, title, subtitle, trailing, href, onClick, chevron = false, className }: ListRowProps) {
  const interactive = Boolean(href || onClick);
  const classes = cn(
    "flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left",
    interactive &&
      "transition-[background-color,transform] duration-200 ease-out-quart hover:bg-surface-sunken/70 active:scale-[0.985] active:bg-surface-sunken focus-visible:-outline-offset-2",
    className,
  );
  const content = (
    <>
      {leading && <span className="shrink-0">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-sm text-fg-muted">{subtitle}</span>}
      </span>
      {trailing && <span className="shrink-0 text-right">{trailing}</span>}
      {chevron && <ChevronRight aria-hidden className="-mr-1 size-[18px] shrink-0 text-fg-subtle" />}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }
  return <div className={classes}>{content}</div>;
}

export interface ListGroupProps {
  children: ReactNode;
  /** Encabezado opcional sobre el grupo. */
  label?: ReactNode;
  className?: string;
}

/** Contenedor redondeado que separa sus filas con líneas finas. */
export function ListGroup({ children, label, className }: ListGroupProps) {
  const rows = Children.toArray(children);
  return (
    <div className={className}>
      {label && <h3 className="mb-2 px-1 text-sm font-semibold text-fg-muted">{label}</h3>}
      <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
        {rows.map((row, i) => (
          <li key={i}>{row}</li>
        ))}
      </ul>
    </div>
  );
}

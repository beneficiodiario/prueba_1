import type { ComponentPropsWithoutRef, HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type CardVariant = "solid" | "glass" | "sunken" | "brand";

const VARIANTS: Record<CardVariant, string> = {
  solid: "border border-line bg-surface shadow-e2",
  glass: "glass shadow-e3",
  sunken: "bg-surface-sunken",
  brand: "bg-brand-gradient text-white shadow-glow",
};

const PADDING = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
} as const;

type CardElement = "div" | "section" | "article" | "aside" | "li";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  variant?: CardVariant;
  radius?: "card" | "blob";
  /** Elevación al pasar el cursor + barrido de brillo. Úsalo cuando toda la tarjeta sea pulsable. */
  interactive?: boolean;
  padding?: keyof typeof PADDING;
  as?: CardElement;
}

/** Superficie base del kit. Radio generoso, sombra suave y variantes de vidrio y marca. */
export function Card({
  variant = "solid",
  radius = "card",
  interactive = false,
  padding = "md",
  as: Tag = "div",
  className,
  ...props
}: CardProps) {
  return (
    <Tag
      data-variant={variant}
      className={cn(
        "relative",
        radius === "card" ? "rounded-card" : "rounded-blob",
        VARIANTS[variant],
        PADDING[padding],
        interactive &&
          "shine transition-[transform,box-shadow] duration-500 ease-out-expo hover:-translate-y-1 hover:shadow-e4 active:translate-y-0 active:scale-[0.985] active:duration-150",
        className,
      )}
      {...props}
    />
  );
}

export interface CardHeaderProps extends ComponentPropsWithoutRef<"div"> {
  /** Acciones alineadas a la derecha (botones, chips). */
  actions?: ReactNode;
}

/** Cabecera de tarjeta: título/descr. a la izquierda y acciones a la derecha. */
export function CardHeader({ actions, className, children, ...props }: CardHeaderProps) {
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)} {...props}>
      <div className="min-w-0 flex-1">{children}</div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Título de tarjeta (Outfit, compacto). `as="h2"` si no hay otro encabezado entre la tarjeta y el título de la pantalla. */
export function CardTitle({ as: Tag = "h3", className, ...props }: ComponentPropsWithoutRef<"h3"> & { as?: "h2" | "h3" }) {
  return <Tag className={cn("font-display text-lg font-bold leading-snug tracking-tight", className)} {...props} />;
}

/** Texto secundario bajo el título; se aclara automáticamente sobre tarjetas `brand`. */
export function CardDescription({ className, ...props }: ComponentPropsWithoutRef<"p">) {
  return (
    <p
      className={cn("mt-0.5 text-sm text-fg-muted in-data-[variant=brand]:text-white/95", className)}
      {...props}
    />
  );
}

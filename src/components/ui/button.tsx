import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./feedback";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "ghost-danger" | "soft" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-display font-semibold tracking-[-0.01em] " +
  "transition-[transform,box-shadow,background-color,color,border-color,filter] duration-300 ease-out-expo " +
  "active:scale-[0.97] active:duration-100 disabled:pointer-events-none disabled:opacity-50 aria-busy:pointer-events-none " +
  "[&_svg]:shrink-0";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-gradient text-white shadow-glow hover:-translate-y-0.5 hover:shadow-glow-lg hover:brightness-110 active:translate-y-0",
  secondary:
    "border border-line bg-surface text-fg shadow-e1 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-e2 active:translate-y-0",
  ghost: "text-fg-muted hover:bg-surface-sunken hover:text-fg",
  "ghost-danger": "text-danger-fg hover:bg-danger/10",
  soft: "bg-brand-500/12 text-brand-fg hover:bg-brand-500/20",
  danger:
    "bg-danger-solid text-white shadow-[0_8px_24px_-8px_rgb(220_38_38/0.55)] hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-11 rounded-btn px-4 text-sm [&_svg]:size-4",
  md: "h-12 rounded-btn px-5 text-[15px] [&_svg]:size-[18px]",
  lg: "h-14 rounded-[18px] px-7 text-base [&_svg]:size-5",
};

export interface ButtonClassOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

/** Clases de botón reutilizables, p. ej. `<Link className={buttonClasses({ variant: "soft" })}>`. */
export function buttonClasses({ variant = "primary", size = "md", fullWidth = false }: ButtonClassOptions = {}): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], fullWidth && "w-full");
}

export interface ButtonProps extends ComponentPropsWithRef<"button">, ButtonClassOptions {
  /** Muestra un spinner y desactiva el botón sin cambiar su ancho. */
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

/** Botón principal del kit. `primary` lleva degradado de marca y brillo. */
export function Button({
  variant,
  size,
  fullWidth,
  loading = false,
  leftIcon,
  rightIcon,
  className,
  children,
  disabled,
  type = "button",
  onClick,
  ...props
}: ButtonProps) {
  // En carga NO se usa `disabled`: un botón enfocado que pasa a disabled pierde el foco
  // (va a <body>) y quien navega con teclado o lector pierde su sitio tras "Guardar".
  // Se marca aria-disabled y se anulan clic y envío implícito mientras dure.
  return (
    <button
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={(e) => {
        if (loading) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={cn(buttonClasses({ variant, size, fullWidth }), "aria-busy:opacity-50", className)}
      {...props}
    >
      {loading ? <Spinner size="sm" /> : leftIcon}
      {children}
      {rightIcon}
    </button>
  );
}

const ICON_SIZES: Record<ButtonSize, string> = {
  sm: "size-11 [&_svg]:size-[18px]",
  md: "size-12 [&_svg]:size-5",
  lg: "size-14 [&_svg]:size-6",
};

export interface IconButtonProps extends Omit<ComponentPropsWithRef<"button">, "aria-label"> {
  /** Obligatorio: describe la acción ("Cerrar", "Más opciones"). */
  "aria-label": string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/** Botón redondo solo con icono. */
export function IconButton({ variant = "ghost", size = "sm", className, type = "button", ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      className={cn(BASE, VARIANTS[variant], ICON_SIZES[size], "rounded-full p-0", className)}
      {...props}
    />
  );
}

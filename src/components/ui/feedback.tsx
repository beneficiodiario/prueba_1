import type { ReactNode } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { IconTile } from "./icon-tile";

const SPINNER_SIZES = { sm: 16, md: 20, lg: 28 } as const;

export interface SpinnerProps {
  size?: keyof typeof SPINNER_SIZES;
  /** Texto para lectores de pantalla; sin él el spinner es decorativo. */
  label?: string;
  className?: string;
}

/** Indicador de carga circular que hereda el color del texto. */
export function Spinner({ size = "md", label, className }: SpinnerProps) {
  const px = SPINNER_SIZES[size];
  return (
    <span role={label ? "status" : undefined} className={cn("inline-flex shrink-0", className)}>
      <svg width={px} height={px} viewBox="0 0 24 24" fill="none" aria-hidden className="animate-spin">
        <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity={0.2} strokeWidth="3" />
        <path d="M21.5 12A9.5 9.5 0 0 0 12 2.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

/** Bloque de carga con brillo. Dale tamaño con `className` (p. ej. `h-5 w-32`). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton", className)} />;
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Estado vacío amable: icono en blob, título, texto y acción opcional. */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-10 text-center", className)}>
      {icon && <IconTile icon={icon} size="lg" className="mb-4" />}
      <h3 className="font-display text-lg font-bold tracking-tight text-fg">{title}</h3>
      {description && <p className="mt-1.5 max-w-xs text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  description?: ReactNode;
  /** Muestra el botón "Reintentar". Úsalo desde un componente cliente. */
  onRetry?: () => void;
  className?: string;
}

/** Estado de error con reintento. */
export function ErrorState({
  title,
  description,
  onRetry,
  className,
}: ErrorStateProps) {
  const { t } = useI18n();
  const body =
    description === undefined
      ? t(
          "No hemos podido cargar estos datos. Comprueba tu conexión e inténtalo de nuevo.",
          "We couldn't load this data. Check your connection and try again.",
        )
      : description;
  return (
    <div role="alert" className={cn("flex flex-col items-center px-6 py-10 text-center", className)}>
      <IconTile icon={<TriangleAlert />} color="var(--danger)" size="lg" className="mb-4" />
      <h3 className="font-display text-lg font-bold tracking-tight text-fg">
        {title ?? t("Algo no ha ido bien", "Something went wrong")}
      </h3>
      {body && <p className="mt-1.5 max-w-xs text-sm text-fg-muted">{body}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-5" leftIcon={<RefreshCw />} onClick={onRetry}>
          {t("Reintentar", "Try again")}
        </Button>
      )}
    </div>
  );
}

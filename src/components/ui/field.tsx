"use client";

import {
  cloneElement,
  useId,
  type ComponentPropsWithRef,
  type ReactElement,
  type ReactNode,
} from "react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

/** Clases compartidas por todos los controles de texto (también las usa AmountInput). */
export const controlClasses =
  "w-full rounded-field border border-transparent bg-surface-sunken text-fg placeholder:text-fg-subtle " +
  "transition-[background-color,border-color,box-shadow] duration-200 ease-out-quart " +
  "hover:border-line focus-visible:outline-hidden focus:border-brand-500 focus:bg-surface focus:ring-4 focus:ring-brand-500/15 " +
  "aria-invalid:border-danger aria-invalid:focus:ring-danger/15 disabled:cursor-not-allowed disabled:opacity-60";

/** Etiqueta de formulario. */
export function Label({ className, ...props }: ComponentPropsWithRef<"label">) {
  return <label className={cn("text-sm font-medium text-fg", className)} {...props} />;
}

export interface InputProps extends ComponentPropsWithRef<"input"> {
  /** Icono a la izquierda (p. ej. `<Search />`). */
  leftIcon?: ReactNode;
}

/** Campo de texto de 48 px con fondo hundido y anillo de foco de marca. */
export function Input({ leftIcon, className, ...props }: InputProps) {
  const input = <input className={cn(controlClasses, "h-12 px-4", leftIcon && "pl-11", className)} {...props} />;
  if (!leftIcon) return input;
  return (
    <div className="relative w-full">
      <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-fg-subtle [&_svg]:size-[18px]">
        {leftIcon}
      </span>
      {input}
    </div>
  );
}

/** Área de texto multilínea. */
export function Textarea({ className, rows = 3, ...props }: ComponentPropsWithRef<"textarea">) {
  return <textarea rows={rows} className={cn(controlClasses, "min-h-24 resize-y px-4 py-3", className)} {...props} />;
}

/** `<select>` nativo (mejor experiencia en móvil) con chevron propio. */
export function Select({ className, children, ...props }: ComponentPropsWithRef<"select">) {
  return (
    <div className="relative w-full">
      <select className={cn(controlClasses, "h-12 appearance-none pl-4 pr-11", className)} {...props}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-subtle"
      />
    </div>
  );
}

/** Mensaje de error bajo un campo. */
export function FieldError({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <p id={id} className={cn("flex items-start gap-1.5 text-sm text-danger-fg", className)}>
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

interface FieldControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

export interface FieldProps {
  label: ReactNode;
  /** Un único control (Input, Select, Textarea, AmountInput…). Recibe id y atributos ARIA. */
  children: ReactElement<FieldControlProps>;
  hint?: ReactNode;
  error?: ReactNode;
  /** Id del control; si se omite se genera uno. */
  id?: string;
  className?: string;
}

/** Envoltorio etiqueta + control + ayuda + error con `htmlFor`, `aria-describedby` y `aria-invalid` correctos. */
export function Field({ label, children, hint, error, id, className }: FieldProps) {
  const auto = useId();
  const controlId = id ?? children.props.id ?? `f-${auto}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [children.props["aria-describedby"], hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={controlId}>{label}</Label>
      {cloneElement(children, {
        id: controlId,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : children.props["aria-invalid"],
      })}
      {hint && (
        <p id={hintId} className="text-sm text-fg-subtle">
          {hint}
        </p>
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

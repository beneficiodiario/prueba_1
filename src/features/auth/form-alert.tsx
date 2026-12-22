"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { cn } from "@/lib/cn";

const TONES = {
  error: { Icon: CircleAlert, box: "border-danger/25 bg-danger/8 text-danger-fg" },
  success: { Icon: CircleCheck, box: "border-success/25 bg-success/10 text-success-fg" },
  info: { Icon: Info, box: "border-brand-500/25 bg-brand-500/8 text-brand-fg" },
} as const;

/**
 * Mensaje de estado del formulario. La región `aria-live` está siempre montada
 * para que los lectores de pantalla anuncien los cambios.
 */
export function FormAlert({
  tone = "error",
  children,
  className,
}: {
  tone?: keyof typeof TONES;
  children?: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const { Icon, box } = TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} aria-live={tone === "error" ? "assertive" : "polite"} className={className}>
      <AnimatePresence initial={false}>
        {children ? (
          <motion.div
            key="alert"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className={cn("flex items-start gap-2.5 rounded-field border px-4 py-3 text-sm leading-snug", box)}
          >
            <Icon aria-hidden className="mt-px size-[18px] shrink-0" />
            <div className="min-w-0 flex-1">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Lleva el foco al primer campo con error, en el orden indicado. */
export function focusFirstInvalid(order: readonly string[], errors: Partial<Record<string, string | undefined>>, idPrefix: string) {
  const first = order.find((key) => errors[key]);
  if (!first) return;
  requestAnimationFrame(() => {
    const el = document.getElementById(`${idPrefix}-${first}`);
    if (el instanceof HTMLElement) el.focus();
  });
}

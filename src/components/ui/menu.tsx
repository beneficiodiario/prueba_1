"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { cn } from "@/lib/cn";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
}

/** Props que el disparador debe aplicar a su botón. */
export interface MenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  onClick: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  "aria-controls": string;
}

export interface MenuProps {
  /** Render prop: `(p) => <IconButton {...p} aria-label="Más opciones"><Ellipsis /></IconButton>`. */
  trigger: (props: MenuTriggerProps) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  /** Nombre accesible del menú. */
  label?: string;
  className?: string;
}

/** Menú desplegable compacto con navegación por flechas; se cierra con Escape o clic fuera. */
export function Menu({ trigger, items, align = "end", label, className }: MenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Índice del item que recibe el foco al abrir. */
  const focusIndexOnOpen = useRef(-1);

  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);

  const focusItem = (i: number) => itemRefs.current[i]?.focus();

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => itemRefs.current[focusIndexOnOpen.current]?.focus());
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      focusIndexOnOpen.current = (e.key === "ArrowUp" ? enabled[enabled.length - 1] : enabled[0]) ?? -1;
      setOpen(true);
    }
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = enabled.indexOf(itemRefs.current.findIndex((el) => el === document.activeElement));
    const last = enabled.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowDown") next = current >= last ? 0 : current + 1;
    else if (e.key === "ArrowUp") next = current <= 0 ? last : current - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    } else if (e.key === "Tab") {
      close(false);
      return;
    }
    if (next === null || enabled.length === 0) return;
    e.preventDefault();
    focusItem(enabled[next]);
  };

  return (
    <div ref={rootRef} className={cn("relative inline-flex", className)}>
      {trigger({
        ref: triggerRef,
        onClick: () => {
          focusIndexOnOpen.current = enabled[0] ?? -1;
          setOpen((o) => !o);
        },
        onKeyDown: onTriggerKeyDown,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": menuId,
      })}
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -4, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
            className={cn(
              "glass absolute top-full z-40 mt-2 min-w-52 rounded-[22px] p-1.5 shadow-e4",
              align === "end" ? "right-0 origin-top-right" : "left-0 origin-top-left",
            )}
          >
            {items.map((it, i) => (
              <button
                key={it.label}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={it.disabled}
                onClick={() => {
                  close(true);
                  it.onSelect();
                }}
                className={cn(
                  "flex h-11 w-full items-center gap-3 rounded-[16px] px-3 text-left text-[15px] font-medium transition-colors",
                  "focus-visible:outline-hidden focus:bg-surface-sunken hover:bg-surface-sunken disabled:pointer-events-none disabled:opacity-45",
                  "[&_svg]:size-[18px] [&_svg]:shrink-0",
                  it.tone === "danger" ? "text-danger-fg" : "text-fg [&_svg]:text-fg-muted",
                )}
              >
                {it.icon}
                {it.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

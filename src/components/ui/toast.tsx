"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";

type ToastKind = "success" | "error" | "info";

export interface ToastOptions {
  description?: string;
  action?: { label: string; onClick: () => void };
  /** Milisegundos hasta cerrarse solo. Por defecto 4000 (8000 si lleva `action`). */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  kind: ToastKind;
  message: string;
}

const MAX_VISIBLE = 3;
let items: ToastItem[] = [];
/** Último texto anunciado por urgencia. Solo cambia al publicar (no al cerrar, que re-anunciaría el anterior). */
let live = { polite: "", assertive: "" };
const EMPTY_LIVE = live;
let nextId = 1;
const listeners = new Set<() => void>();
const EMPTY: ToastItem[] = [];

function emit() {
  for (const l of listeners) l();
}

function push(kind: ToastKind, message: string, opts: ToastOptions = {}): number {
  const id = nextId++;
  const item: ToastItem = { id, kind, message, ...opts };
  items = [...items, item].slice(-MAX_VISIBLE);
  live = kind === "error" ? { ...live, assertive: announcementText(item) } : { ...live, polite: announcementText(item) };
  emit();
  return id;
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/** Avisos efímeros invocables desde cualquier código cliente. Requiere un `<Toaster />` montado. */
export const toast = {
  success: (message: string, opts?: ToastOptions) => push("success", message, opts),
  error: (message: string, opts?: ToastOptions) => push("error", message, opts),
  info: (message: string, opts?: ToastOptions) => push("info", message, opts),
  dismiss,
};

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

const KIND = {
  success: { Icon: CircleCheck, color: "text-success-fg", tile: "bg-success/14" },
  error: { Icon: CircleAlert, color: "text-danger-fg", tile: "bg-danger/14" },
  info: { Icon: Info, color: "text-brand-fg", tile: "bg-brand-500/14" },
} as const;

/** Duración por defecto: más larga si hay una acción (p. ej. "Deshacer") para dar tiempo a usarla. */
export function toastDuration(item: Pick<ToastOptions, "duration" | "action">): number {
  return item.duration ?? (item.action ? 8000 : 4000);
}

/**
 * Texto para la región viva al publicar un aviso. Alterna un espacio duro según el id
 * para que dos avisos idénticos seguidos cambien el texto y se vuelvan a anunciar.
 */
export function announcementText(item: Pick<ToastItem, "id" | "message" | "description">): string {
  const text = item.description ? `${item.message}. ${item.description}` : item.message;
  return item.id % 2 === 0 ? `${text}\u00a0` : text;
}

function ToastView({ item }: { item: ToastItem }) {
  const { t } = useI18n();
  // Pausa mientras el puntero está encima O el foco dentro (antes, salir con el ratón
  // reanudaba el cierre aunque el foco siguiera en el botón de acción).
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const reduced = useReducedMotion();
  const { Icon, color, tile } = KIND[item.kind];
  const duration = toastDuration(item);

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => dismiss(item.id), duration);
    return () => window.clearTimeout(t);
  }, [paused, item.id, duration]);

  // El anuncio lo hacen las regiones vivas persistentes del Toaster: una región que se
  // inserta ya con su texto no se anuncia de forma fiable (VoiceOver/NVDA la ignoran).
  return (
    <motion.li
      layout={!reduced}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      drag={reduced ? false : "x"}
      dragSnapToOrigin
      dragElastic={0.5}
      onDragEnd={(_, info) => {
        if (Math.abs(info.offset.x) > 90 || Math.abs(info.velocity.x) > 500) dismiss(item.id);
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      className="glass pointer-events-auto flex min-h-14 w-full touch-pan-y items-center gap-3 rounded-blob py-2 pl-2.5 pr-1.5 shadow-e4"
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tile, color)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1 py-1">
        <p className="text-[15px] font-medium leading-snug text-fg">{item.message}</p>
        {item.description && <p className="text-sm leading-snug text-fg-muted">{item.description}</p>}
      </div>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick();
            dismiss(item.id);
          }}
          className="h-10 shrink-0 rounded-pill px-3.5 font-display text-sm font-semibold text-brand-fg transition-colors hover:bg-brand-500/12 active:scale-[0.96]"
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label={t("Cerrar aviso", "Dismiss")}
        onClick={() => dismiss(item.id)}
        className="grid size-10 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-surface-sunken hover:text-fg"
      >
        <X aria-hidden className="size-4" />
      </button>
    </motion.li>
  );
}

/** Contenedor de avisos. Móntalo una vez (en el layout de la app). */
export function Toaster() {
  const { t } = useI18n();
  const list = useSyncExternalStore(subscribe, () => items, () => EMPTY);
  const { polite, assertive } = useSyncExternalStore(subscribe, () => live, () => EMPTY_LIVE);
  return (
    <section
      aria-label={t("Notificaciones", "Notifications")}
      className={cn(
        "pointer-events-none fixed left-0 right-0 z-[60] mx-auto flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2",
        // Por encima de la barra inferior Y del botón central elevado (sobresale ~28 px).
        "bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+28px)]",
        // La barra inferior sigue visible hasta `lg`: en tablet el aviso va a la derecha pero sin taparla.
        "sm:left-auto sm:right-6 sm:mx-0 sm:w-96 sm:max-w-none lg:bottom-6",
      )}
    >
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {polite}
      </p>
      <p role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">
        {assertive}
      </p>
      <ol className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {list.map((t) => (
            <ToastView key={t.id} item={t} />
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}

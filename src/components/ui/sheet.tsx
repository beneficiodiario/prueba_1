"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { X } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { Button, IconButton } from "./button";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const EXPO = [0.16, 1, 0.3, 1] as const;

const noopSubscribe = () => () => {};

/** `true` solo en el cliente, tras hidratar (para el portal). */
function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

function subscribeViewport(cb: () => void) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  vv.addEventListener("resize", cb);
  vv.addEventListener("scroll", cb);
  return () => {
    vv.removeEventListener("resize", cb);
    vv.removeEventListener("scroll", cb);
  };
}

/** "inset|alto": hueco que ocupa el teclado en pantalla bajo el viewport visual (iOS no redimensiona el layout). */
function viewportSnapshot(): string {
  const vv = window.visualViewport;
  // Con zoom de pellizco el viewport visual también encoge: no es el teclado.
  if (!vv || Math.abs(vv.scale - 1) > 0.01) return "0|0";
  const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  return `${inset}|${Math.round(vv.height)}`;
}

/** Alto del teclado virtual (0 si no hay) y alto visible, para que el pie de la hoja quede encima. */
function useKeyboardInset(): { inset: number; visibleHeight: number } {
  const snap = useSyncExternalStore(subscribeViewport, viewportSnapshot, () => "0|0");
  const [inset, visibleHeight] = snap.split("|").map(Number);
  // Por debajo de ~80 px son barras del navegador que aparecen/desaparecen, no un teclado.
  return inset > 80 ? { inset, visibleHeight } : { inset: 0, visibleHeight: 0 };
}

let scrollLocks = 0;
let savedOverflow = "";
let savedPaddingRight = "";

function lockScroll() {
  if (scrollLocks++ > 0) return;
  const body = document.body;
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  savedOverflow = body.style.overflow;
  savedPaddingRight = body.style.paddingRight;
  body.style.overflow = "hidden";
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
}

function unlockScroll() {
  if (--scrollLocks > 0) return;
  document.body.style.overflow = savedOverflow;
  document.body.style.paddingRight = savedPaddingRight;
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Zona fija inferior para acciones (respeta el área segura). */
  footer?: ReactNode;
  size?: "md" | "lg";
  className?: string;
}

/**
 * Modal adaptable: hoja inferior arrastrable en móvil y diálogo centrado desde `sm`.
 * Portal, bloqueo de scroll, foco atrapado y restaurado, Escape y clic fuera cierran.
 * Marca con `data-autofocus` el elemento que debe recibir el foco al abrir.
 */
export function Sheet({ open, onClose, title, description, children, footer, size = "md", className }: SheetProps) {
  const isClient = useIsClient();
  const { t } = useI18n();
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const reduced = useReducedMotion();
  const dragControls = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descId = useId();
  const keyboard = useKeyboardInset();
  const kbInset = isDesktop ? 0 : keyboard.inset;

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Depende de `isClient`: si la hoja se monta ya abierta (p. ej. ?nuevo=gasto), el panel no
  // existe hasta el render posterior a hidratar y el foco inicial se perdía.
  useEffect(() => {
    if (!open || !isClient) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lockScroll();
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      (panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      unlockScroll();
      previous?.focus({ preventScroll: true });
    };
  }, [open, isClient]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const firstEl = items[0];
    const lastEl = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === firstEl || active === panelRef.current)) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && active === lastEl) {
      e.preventDefault();
      firstEl.focus();
    }
  };

  const panelMotion = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
    : isDesktop
      ? {
          initial: { opacity: 0, scale: 0.95, y: 16 },
          animate: { opacity: 1, scale: 1, y: 0 },
          exit: { opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.18 } },
          transition: { duration: 0.45, ease: EXPO },
        }
      : {
          initial: { y: "100%" },
          animate: { y: 0 },
          exit: { y: "100%", transition: { duration: 0.28, ease: [0.4, 0, 1, 1] as const } },
          transition: { duration: 0.5, ease: EXPO },
        };

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="sheet"
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
          style={kbInset ? { paddingBottom: kbInset } : undefined}
          onKeyDown={onKeyDown}
        >
          <motion.div
            aria-hidden
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={() => onCloseRef.current()}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            drag={isDesktop || reduced ? false : "y"}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onCloseRef.current();
            }}
            {...panelMotion}
            style={kbInset ? { maxHeight: Math.round(keyboard.visibleHeight * 0.96) } : undefined}
            className={cn(
              "relative flex max-h-[92dvh] w-full flex-col overflow-hidden border border-line/60 bg-surface shadow-e4 outline-none",
              "rounded-t-sheet sm:rounded-blob",
              size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg",
              className,
            )}
          >
            <div
              onPointerDown={(e) => {
                if (!isDesktop) dragControls.start(e);
              }}
              className="shrink-0 touch-none px-5 pt-2.5 sm:touch-auto sm:px-6 sm:pt-6"
            >
              <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong sm:hidden" />
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1 pt-1.5">
                  <h2 id={titleId} className="font-display text-xl font-bold leading-tight tracking-tight text-fg">
                    {title}
                  </h2>
                  {description && (
                    <p id={descId} className="mt-1 text-sm text-fg-muted">
                      {description}
                    </p>
                  )}
                </div>
                <IconButton aria-label={t("Cerrar", "Close")} onClick={() => onCloseRef.current()} className="-mr-2 -mt-0.5">
                  <X />
                </IconButton>
              </div>
            </div>

            {children !== undefined && (
              <div
                className={cn(
                  "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 sm:px-6",
                  footer ? "pb-4" : "pb-[calc(1.25rem+var(--safe-bottom))] sm:pb-6",
                )}
              >
                {children}
              </div>
            )}

            {footer && (
              <div
                className={cn(
                  "shrink-0 px-5 pb-[calc(1rem+var(--safe-bottom))] sm:px-6 sm:pb-6",
                  children !== undefined ? "border-t border-line/70 pt-3" : "pt-5",
                )}
              >
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "brand";
  loading?: boolean;
}

/** Confirmación breve (p. ej. borrar un movimiento). En `danger` el foco inicial va a "Cancelar". */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "danger",
  loading = false,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  return (
    <Sheet
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      description={description}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={loading} data-autofocus={tone === "danger" ? "" : undefined} className="sm:min-w-28">
            {cancelLabel ?? t("Cancelar", "Cancel")}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={onConfirm}
            loading={loading}
            data-autofocus={tone === "brand" ? "" : undefined}
            className="sm:min-w-28"
          >
            {confirmLabel ?? t("Confirmar", "Confirm")}
          </Button>
        </div>
      }
    />
  );
}

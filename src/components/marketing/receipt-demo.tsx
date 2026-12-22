"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { Calendar, Check, Pause, Play, ShoppingCart, Smartphone, Store } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Ticket ilustrativo: los importes suman exactamente el total. */
const LINES = [
  ["PAN BARRA", "1,20"],
  ["LECHE ENTERA X6", "5,82"],
  ["TOMATE RAMA", "2,47"],
  ["ACEITE OLIVA 1L", "8,95"],
  ["YOGUR NATURAL", "1,89"],
  ["PECHUGA POLLO", "6,40"],
  ["CAFE MOLIDO", "3,15"],
  ["DETERGENTE", "12,30"],
] as const;
const LINES_EN = [
  ["BREAD LOAF", "1.20"],
  ["WHOLE MILK X6", "5.82"],
  ["VINE TOMATOES", "2.47"],
  ["OLIVE OIL 1L", "8.95"],
  ["PLAIN YOGHURT", "1.89"],
  ["CHICKEN BREAST", "6.40"],
  ["GROUND COFFEE", "3.15"],
  ["DETERGENT", "12.30"],
] as const;

type Phase = 0 | 1 | 2 | 3;
/** Duración de cada fase en ms: foto, lectura, relleno, guardado. */
const DURATIONS: Record<Phase, number> = { 0: 900, 1: 2300, 2: 2600, 3: 2600 };
const EXPO = [0.16, 1, 0.3, 1] as const;

const FIELDS = [
  { id: "merchant", label: { es: "Comercio", en: "Merchant" }, value: { es: "Mercadona", en: "Mercadona" }, icon: Store },
  { id: "amount", label: { es: "Importe", en: "Amount" }, value: { es: "42,18 €", en: "€42.18" }, icon: null },
  { id: "date", label: { es: "Fecha", en: "Date" }, value: { es: "28 nov 2026", en: "28 Nov 2026" }, icon: Calendar },
  { id: "category", label: { es: "Categoría", en: "Category" }, value: { es: "Supermercado", en: "Groceries" }, icon: ShoppingCart },
] as const;

function ZigZag() {
  const teeth = 18;
  const w = 100 / teeth;
  let d = "M0 0";
  for (let i = 0; i < teeth; i++) d += ` L${i * w + w / 2} 6 L${(i + 1) * w} 0`;
  return (
    <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="block h-2.5 w-full" aria-hidden>
      <path d={`${d} Z`} fill="#fff" />
    </svg>
  );
}

/** Demostración en bucle: un ticket se lee y se convierte en un gasto rellenado. */
export function ReceiptDemo() {
  const { t, lang } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>(0);
  // WCAG 2.2.2: una animación en bucle de más de 5 s debe poder pausarse.
  const [paused, setPaused] = useState(false);
  const current: Phase = reduced ? 3 : phase;

  useEffect(() => {
    if (reduced || !inView || paused) return;
    const timer = window.setTimeout(() => setPhase((p) => ((p + 1) % 4) as Phase), DURATIONS[phase]);
    return () => window.clearTimeout(timer);
  }, [phase, inView, reduced, paused]);

  const highlight = current >= 2;

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div
        ref={ref}
        role="img"
        aria-label={t(
          "Ejemplo ilustrativo: un ticket de supermercado de 42,18 € se lee en el móvil y se convierte en un gasto con comercio, importe, fecha y categoría ya rellenados.",
          "Illustrative example: a €42.18 supermarket receipt is read on the phone and becomes an expense with merchant, amount, date and category already filled in.",
        )}
        className="relative flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-center sm:gap-6"
      >
        {/* Ticket */}
        <motion.div
          aria-hidden
          animate={current === 0 && !reduced ? { y: 8, opacity: 0.6, rotate: -4 } : { y: 0, opacity: 1, rotate: -2 }}
          transition={{ duration: 0.7, ease: EXPO }}
          className="relative w-[210px] shrink-0 drop-shadow-[0_18px_30px_rgb(15_23_42/0.18)]"
        >
          <div className="relative overflow-hidden rounded-t-2xl bg-white px-4 pt-4 pb-3 font-mono text-[10.5px] leading-[1.55] text-slate-700">
            <p className={cn("text-center text-[12px] font-bold text-slate-900 transition-colors duration-500", highlight && "rounded bg-cyan-100")}>
              MERCADONA S.A.
            </p>
            <p className="text-center text-slate-500">{t("C/ EJEMPLO 12 · VALENCIA", "12 EXAMPLE ST · VALENCIA")}</p>
            <p className={cn("mt-1 text-center transition-colors duration-500", highlight && "rounded bg-cyan-100")}>28/11/2026 18:42</p>
            <div className="my-2 border-t border-dashed border-slate-300" />
            <ul>
              {(lang === "en" ? LINES_EN : LINES).map(([name, price]) => (
                <li key={name} className="flex justify-between gap-2">
                  <span className="truncate">{name}</span>
                  <span className="tabular">{price}</span>
                </li>
              ))}
            </ul>
            <div className="my-2 border-t border-dashed border-slate-300" />
            <p
              className={cn(
                "flex justify-between text-[12px] font-bold text-slate-900 transition-colors duration-500",
                highlight && "rounded bg-cyan-100",
              )}
            >
              <span>TOTAL</span>
              <span className="tabular">{t("42,18 EUR", "42.18 EUR")}</span>
            </p>
            <p className="mt-1 text-center text-slate-400">{t("GRACIAS POR SU COMPRA", "THANK YOU FOR SHOPPING")}</p>

            {/* Línea de lectura */}
            {current === 1 && (
              <div
                className="animate-scan pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent via-cyan-400/35 to-transparent [--scan-travel:250px]"
              >
                <div className="absolute inset-x-0 top-1/2 h-0.5 bg-cyan-400 shadow-[0_0_12px_2px_rgb(34_211_238/0.7)]" />
              </div>
            )}
          </div>
          <ZigZag />
        </motion.div>

        {/* Gasto rellenado */}
        <div aria-hidden className="w-full max-w-[290px] rounded-blob border border-line bg-surface p-4 shadow-e3">
          <div className="flex items-center justify-between">
            <p className="font-display text-[15px] font-bold text-fg">{t("Nuevo gasto", "New expense")}</p>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-[11px] font-semibold transition-colors duration-500",
                current === 1 ? "bg-brand-500/14 text-brand-fg" : "bg-surface-sunken text-fg-muted",
              )}
            >
              <Smartphone className="size-3.5" />
              {current === 1 ? t("Leyendo en tu móvil…", "Reading on your phone…") : t("Leído en tu móvil", "Read on your phone")}
            </span>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {FIELDS.map((f, i) => {
              const filled = current >= 2;
              return (
                <li key={f.id} className="flex min-h-11 items-center gap-3 rounded-field bg-surface-sunken px-3">
                  <span className="w-[70px] shrink-0 text-xs text-fg-subtle">{f.label[lang]}</span>
                  <AnimatePresence mode="wait" initial={false}>
                    {filled ? (
                      <motion.span
                        key="v"
                        initial={reduced ? false : { opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45, delay: reduced ? 0 : i * 0.35, ease: EXPO }}
                        className={cn(
                          "flex min-w-0 items-center gap-2 text-sm font-semibold text-fg",
                          f.id === "amount" && "money text-base",
                        )}
                      >
                        {f.icon && f.id === "category" ? (
                          <IconTile icon={f.icon} size="sm" color="#00B4D8" />
                        ) : null}
                        <span className="truncate">{f.value[lang]}</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key="e"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="skeleton h-3 w-24" style={inView ? undefined : { animationPlayState: "paused" }}
                      />
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>
          <div
            className={cn(
              "mt-3 flex h-11 items-center justify-center gap-2 rounded-btn font-display text-sm font-semibold transition-all duration-500 ease-out-expo",
              current === 3 ? "bg-success/14 text-success-fg" : "bg-brand-gradient text-white shadow-glow",
              current < 2 && "opacity-50",
            )}
          >
            {current === 3 ? (
              <>
                <Check className="size-4" strokeWidth={2.8} /> {t("Gasto guardado", "Expense saved")}
              </>
            ) : (
              t("Guardar gasto", "Save expense")
            )}
          </div>
        </div>
      </div>
      {/* Con movimiento reducido la demo ya está quieta: el botón se oculta por CSS (sin desajuste de hidratación). */}
      <button
        type="button"
        onClick={() => setPaused((v) => !v)}
        className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-line bg-surface px-4 text-sm font-medium text-fg-muted transition-colors hover:border-line-strong hover:text-fg motion-reduce:hidden"
      >
        {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
        {paused ? t("Reanudar animación", "Resume animation") : t("Pausar animación", "Pause animation")}
      </button>
    </div>
  );
}

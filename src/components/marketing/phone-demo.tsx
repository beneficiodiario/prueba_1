"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { Bitcoin, Briefcase, Home, LineChart, Plus, ReceiptText, ShieldCheck, ShoppingCart, Wallet } from "lucide-react";
import { AreaChart, DonutChart } from "@/components/charts";
import { AnimatedNumber, Delta, IconTile } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { site } from "@/lib/site";

/** Todo lo que aparece aquí es ilustrativo y se rotula como "Datos de ejemplo". */
const NET_WORTH_CENTS = 1_248_035;
const HISTORY = [
  { label: "dic", value: 9_620 },
  { label: "ene", value: 9_910 },
  { label: "feb", value: 9_780 },
  { label: "mar", value: 10_240 },
  { label: "abr", value: 10_120 },
  { label: "may", value: 10_660 },
  { label: "jun", value: 10_980 },
  { label: "jul", value: 10_840 },
  { label: "ago", value: 11_430 },
  { label: "sep", value: 11_720 },
  { label: "oct", value: 11_960 },
  { label: "nov", value: 12_480 },
];
const SPENDING = [
  { id: "casa", label: "Casa", value: 620, color: "#0077B6" },
  { id: "super", label: "Súper", value: 310, color: "#00B4D8" },
  { id: "ocio", label: "Ocio", value: 140, color: "#F59E0B" },
  { id: "otros", label: "Otros", value: 95, color: "#8B5CF6" },
];

const EXPO = [0.16, 1, 0.3, 1] as const;
const euros = (n: number) => formatMoney(Math.round(n * 100), "EUR", { trimZeros: true });

const screen: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.45 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EXPO } },
};

/** Móvil estilizado con un mini panel construido con los componentes reales de la app. */
export function PhoneDemo() {
  const reduced = useReducedMotion();
  const [worth, setWorth] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => setWorth(NET_WORTH_CENTS), reduced ? 0 : 650);
    return () => window.clearTimeout(t);
  }, [reduced]);

  return (
    <div className="relative mx-auto w-[min(100%,316px)]">
      {/* Tarjetas flotantes (solo en pantallas anchas) */}
      <motion.div
        aria-hidden
        initial={reduced ? false : { opacity: 0, x: -24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.8, delay: 1.5, ease: EXPO }}
        className="absolute top-[34%] -left-[148px] z-20 hidden xl:block"
      >
        <div className="glass animate-float flex items-center gap-3 rounded-card py-2.5 pr-4 pl-2.5 shadow-e4">
          <IconTile icon={ReceiptText} size="sm" color="var(--brand-500)" />
          <div>
            <p className="text-xs text-fg-muted">Ticket leído</p>
            <p className="money text-[15px] font-bold text-fg">Mercadona · 42,18 €</p>
          </div>
        </div>
      </motion.div>
      <motion.div
        aria-hidden
        initial={reduced ? false : { opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.8, delay: 1.75, ease: EXPO }}
        className="absolute top-[64%] -right-[136px] z-20 hidden xl:block"
      >
        <div className="glass flex items-center gap-3 rounded-card py-2.5 pr-4 pl-2.5 shadow-e4 [animation:float_7s_ease-in-out_-3s_infinite]">
          <IconTile icon={ShieldCheck} size="sm" color="#10B981" />
          <div>
            <p className="text-xs text-fg-muted">Ledger</p>
            <p className="text-[15px] font-semibold text-fg">Solo lectura</p>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={reduced ? false : { opacity: 0, y: 48, rotate: -3, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={{ duration: 1.1, ease: EXPO }}
        className="relative rounded-[50px] bg-slate-900 p-[9px] shadow-[0_40px_90px_-30px_rgb(0_119_182/0.55),0_18px_40px_-18px_rgb(15_23_42/0.5)] ring-1 ring-white/10 dark:bg-slate-800"
      >
        <span
          className="absolute -top-3 left-1/2 z-30 -translate-x-1/2 rounded-pill bg-brand-gradient px-3 py-1 text-xs font-semibold whitespace-nowrap text-white shadow-glow"
        >
          Datos de ejemplo
        </span>
        <div
          role="img"
          aria-label={`Vista de ${site.name} con datos de ejemplo: patrimonio de ${formatMoney(NET_WORTH_CENTS)}, subida del 4,2 % este mes, gráfico de evolución, gastos del mes por categoría y últimos movimientos.`}
          className="relative h-[600px] overflow-hidden rounded-[41px] bg-bg"
        >
          {/* Isla del móvil */}
          <div aria-hidden className="absolute top-2.5 left-1/2 z-20 h-[26px] w-[92px] -translate-x-1/2 rounded-pill bg-slate-900" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(120%_80%_at_50%_0%,color-mix(in_srgb,var(--brand-500)_22%,transparent),transparent)]" />

          <motion.div
            aria-hidden
            inert
            variants={screen}
            initial={reduced ? false : "hidden"}
            animate="show"
            className="relative flex h-full flex-col gap-3 px-4 pt-12"
          >
            <motion.div variants={item} className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-fg-muted">Patrimonio total</p>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-fg-subtle">
                <span className="live-dot scale-75" /> En directo
              </span>
            </motion.div>
            <motion.div variants={item} className="-mt-2 flex items-end gap-2">
              <AnimatedNumber
                value={worth}
                duration={1.6}
                format={(n) => formatMoney(Math.round(n))}
                className="text-[34px] leading-none font-extrabold text-fg"
              />
            </motion.div>
            <motion.div variants={item} className="-mt-1 flex items-center gap-2 text-xs text-fg-muted">
              <Delta ratio={0.042} size="sm" /> este mes
            </motion.div>

            <motion.div variants={item} className="-mx-2">
              <AreaChart
                data={HISTORY}
                height={104}
                showAxis={false}
                showGrid={false}
                formatValue={euros}
                ariaLabel="Evolución de ejemplo del patrimonio"
              />
            </motion.div>

            <motion.div variants={item} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 shadow-e1">
              <DonutChart segments={SPENDING} size={78} thickness={10} ariaLabel="Gastos de ejemplo por categoría" />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-fg-muted">Gastos de noviembre</p>
                <p className="money text-lg font-bold text-fg">1.165 €</p>
                <ul className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5">
                  {SPENDING.map((s) => (
                    <li key={s.id} className="flex items-center gap-1.5 text-[11px] text-fg-muted">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                      {s.label}
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>

            <motion.ul variants={item} className="divide-y divide-line/70 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
              <li className="flex items-center gap-2.5 px-3 py-2">
                <IconTile icon={ShoppingCart} size="sm" color="#00B4D8" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-fg">Mercadona</p>
                  <p className="text-[11px] text-fg-subtle">Supermercado · hoy</p>
                </div>
                <span className="money text-[13px] font-semibold text-fg">−42,18 €</span>
              </li>
              <li className="flex items-center gap-2.5 px-3 py-2">
                <IconTile icon={Briefcase} size="sm" color="#10B981" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-fg">Nómina</p>
                  <p className="text-[11px] text-fg-subtle">Ingreso · 28 nov</p>
                </div>
                <span className="money text-[13px] font-semibold text-success-fg">+1.850,00 €</span>
              </li>
              <li className="flex items-center gap-2.5 px-3 py-2">
                <IconTile icon={Bitcoin} size="sm" color="#F59E0B" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-fg">Bitcoin</p>
                  <p className="font-mono text-[11px] text-fg-subtle">0,0125 BTC</p>
                </div>
                <Delta ratio={0.031} size="sm" />
              </li>
            </motion.ul>
          </motion.div>

          {/* Barra de pestañas */}
          <div aria-hidden inert className="absolute inset-x-3 bottom-3 z-10">
            <div className="glass grid h-14 grid-cols-5 items-center rounded-pill px-1 shadow-e3">
              {[Home, ReceiptText, null, LineChart, Wallet].map((Icon, i) =>
                Icon ? (
                  <span key={i} className={i === 0 ? "mx-auto text-brand-fg" : "mx-auto text-fg-subtle"}>
                    <Icon className="size-5" strokeWidth={2.1} />
                  </span>
                ) : (
                  <span
                    key={i}
                    className="bg-brand-gradient mx-auto -mt-5 inline-flex size-12 items-center justify-center rounded-full text-white shadow-glow ring-4 ring-bg"
                  >
                    <Plus className="size-6" strokeWidth={2.6} />
                  </span>
                ),
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

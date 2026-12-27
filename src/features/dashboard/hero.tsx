"use client";

import Link from "@/components/host/link";
import { ChevronRight } from "lucide-react";
import { FlowWave } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { AnimatedNumber } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney, formatPercent } from "@/lib/money";

export interface HeroCell {
  label: string;
  cents: number;
  href: string;
  /** Muestra el importe con signo (+/−). */
  signed?: boolean;
}

export interface DashboardHeroProps {
  /** Texto sobre la cifra principal ("Patrimonio", "Balance de diciembre"…). */
  label: string;
  valueCents: number;
  currency: string;
  /** Variación como ratio (0.12 = +12 %). null = no se muestra. */
  deltaRatio?: number | null;
  /** Variación en dinero que acompaña al porcentaje. */
  deltaCents?: number | null;
  /** Texto tras la variación ("ganancia total", "hoy"…). */
  deltaCaption?: string;
  /** Aviso discreto bajo la cifra (p. ej. precios no actualizados). */
  note?: string;
  cells: HeroCell[];
  /** Con importes negativos el río se atenúa. */
  calm?: boolean;
}

/**
 * La pieza central del inicio: la cifra grande sobre el "caudal",
 * un río de ondas que fluye despacio con los colores de la marca.
 */
export function DashboardHero({
  label,
  valueCents,
  currency,
  deltaRatio = null,
  deltaCents = null,
  deltaCaption,
  note,
  cells,
  calm = false,
}: DashboardHeroProps) {
  const { locale } = useI18n();
  const positive = (deltaRatio ?? deltaCents ?? 0) >= 0;
  const hasDelta = deltaRatio !== null || deltaCents !== null;

  return (
    <section
      aria-label={label}
      className="bg-brand-gradient relative isolate overflow-hidden rounded-blob text-white shadow-glow"
    >
      {/* Luz superior y río */}
      <div
        aria-hidden
        className="absolute -right-16 -top-24 size-72 rounded-full bg-brand-400/55 blur-3xl"
      />
      {/* Río más tenue: a 0,45 aclaraba tanto el pie de la tarjeta que el texto blanco de las celdas apenas se leía. */}
      <div className="absolute inset-x-0 bottom-0 h-[58%] opacity-30">
        <FlowWave className="h-full" tone="light" intensity={calm ? 0.35 : 0.9} />
      </div>

      <div className="relative flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-white/95">{label}</p>
          <AnimatedNumber
            value={valueCents}
            format={(n) => formatMoney(Math.round(n), currency, { locale })}
            className={cn(
              "money block font-extrabold leading-none",
              // "1.234.567,89 €" a 11vw no cabe en 360 px y la tarjeta (overflow-hidden) lo recortaba.
              formatMoney(valueCents, currency, { locale }).length > 11
                ? "text-[clamp(2rem,8.5vw,3.25rem)]"
                : "text-[clamp(2.5rem,11vw,4rem)]",
            )}
          />
          {hasDelta ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white">
              {deltaRatio !== null ? (
                <span
                  className={cn(
                    "tabular inline-flex h-7 items-center rounded-pill px-2.5 font-display text-[13px] font-bold backdrop-blur-sm",
                    positive ? "bg-white/22" : "bg-slate-950/25",
                  )}
                >
                  {formatPercent(deltaRatio, { locale })}
                </span>
              ) : null}
              {deltaCents !== null ? (
                <span className="tabular font-semibold">{formatMoney(deltaCents, currency, { locale, signed: true })}</span>
              ) : null}
              {deltaCaption ? <span className="text-white/95">{deltaCaption}</span> : null}
            </p>
          ) : null}
          {note ? <p className="text-[13px] text-white/95">{note}</p> : null}
        </div>

        {cells.length > 0 ? (
          <ul
            className={cn(
              "grid gap-2",
              cells.length === 1
                ? "grid-cols-1"
                : cells.length > 4
                  ? "grid-cols-2 sm:grid-cols-3"
                  : "grid-cols-2 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none",
            )}
          >
            {cells.map((cell, i) => (
              <li key={cell.label} className={cn("min-w-0", cells.length % 2 === 1 && cells.length > 1 && i === cells.length - 1 && (cells.length > 4 ? "col-span-2" : "max-sm:col-span-2"))}>
                <Link
                  href={cell.href}
                  className="group flex h-full flex-col gap-0.5 rounded-[18px] bg-[rgb(2_24_48/0.3)] px-3.5 py-3 ring-1 ring-inset ring-white/25 backdrop-blur-md transition-[background-color,transform] duration-200 hover:bg-[rgb(2_24_48/0.42)] active:scale-[0.97]"
                >
                  <span className="flex items-center justify-between gap-1 text-[13px] text-white/95">
                    <span className="truncate">{cell.label}</span>
                    <ChevronRight className="size-3.5 shrink-0 opacity-60 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </span>
                  {/* Se parte en vez de recortarse: un importe con "…" no es un importe. */}
                  <span className="money text-[clamp(0.875rem,4.5vw,1.0625rem)] font-bold [overflow-wrap:anywhere] sm:text-lg">
                    {formatMoney(cell.cents, currency, { locale, signed: cell.signed, trimZeros: true })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

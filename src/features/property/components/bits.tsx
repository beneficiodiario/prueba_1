import type { ReactNode } from "react";
import { Building2, CarFront, House, KeyRound, Store, TreePalm, Trees, type LucideIcon } from "lucide-react";
import { IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { PropertyKind } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";

const ICONS: Record<PropertyKind, LucideIcon> = {
  home: House,
  rental: KeyRound,
  second: TreePalm,
  commercial: Store,
  garage: CarFront,
  land: Trees,
};

export function PropertyTile({ kind }: { kind: PropertyKind }) {
  const Icon = ICONS[kind] ?? Building2;
  return <IconTile icon={<Icon />} color="var(--brand-fg)" />;
}

/** 2.5 → "2,5": un tanto por ciento para escribirlo en un campo. */
export function percentText(percent: number | null, lang: Lang): string {
  return percent === null ? "" : String(+percent.toFixed(3)).replace(".", lang === "es" ? "," : ".");
}

/** "2,5" → 2.5. null si está vacío y NaN si no es un número (el servidor lo rechaza en su campo). */
export function parsePercentText(text: string): number | null {
  const clean = text.replace("%", "").trim().replace(",", ".");
  return clean ? Number(clean) : null;
}

/** Trimestre en palabras: "2026Q3" → "3.er trimestre de 2026". */
export function quarterLabel(quarter: string, lang: Lang): string {
  const [year, n] = [quarter.slice(0, 4), Number(quarter.slice(5))];
  return lang === "es" ? `${n}.${n === 1 || n === 3 ? "er" : "º"} trimestre de ${year}` : `Q${n} ${year}`;
}

/** Dato con su nombre, para las listas de la ficha. */
export function Fact({ label, hint, children, strong = false }: { label: ReactNode; hint?: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="min-w-0 text-[15px] text-fg-muted">
        {label}
        {hint ? <span className="block text-[13px] text-fg-subtle">{hint}</span> : null}
      </dt>
      <dd className={cn("money max-w-[60%] text-right text-[15px] text-fg [overflow-wrap:anywhere]", strong ? "font-bold" : "font-semibold")}>{children}</dd>
    </div>
  );
}

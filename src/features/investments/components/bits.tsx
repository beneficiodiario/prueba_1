"use client";

import { useEffect, useState } from "react";
import { Bitcoin, Building2, CalendarClock, ChartCandlestick, Coins, Gem, HandCoins, Landmark, PiggyBank, Split, Umbrella, type LucideIcon } from "lucide-react";
import { useHost } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatTimeAgo } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import type { AssetKind } from "@/lib/db/schema/investments";
import { safeLogoUrl } from "@/server/market/types";

const KIND_ICON: Record<AssetKind, LucideIcon> = {
  crypto: Bitcoin,
  stock: Building2,
  etf: ChartCandlestick,
  fund: Landmark,
  commodity: Gem,
  pension: Umbrella,
  crowdfunding: HandCoins,
  fixed: CalendarClock,
  option: Split,
  metal: Coins,
  custom: PiggyBank,
};

const KIND_COLOR: Record<AssetKind, string> = {
  crypto: "#F59E0B",
  stock: "#6366F1",
  etf: "var(--brand-500)",
  fund: "#0077B6",
  commodity: "#14B8A6",
  pension: "#8B5CF6",
  crowdfunding: "#F97316",
  fixed: "#0EA5E9",
  option: "#EC4899",
  metal: "#CA8A04",
  custom: "#10B981",
};

/** Logo del activo (CoinGecko) o, si no hay o falla, una baldosa con el icono de su tipo. */
export function AssetLogo({
  logoUrl,
  kind,
  size = "md",
  className,
}: {
  logoUrl: string | null;
  kind: AssetKind;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const px = size === "sm" ? 36 : size === "lg" ? 56 : 44;
  const src = safeLogoUrl(logoUrl);
  if (src && !failed) {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-surface-sunken p-1", className)}
        style={{ width: px, height: px }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- logos remotos pequeños; next/image exigiría configurar dominios */}
        <img
          src={src}
          alt=""
          width={px - 8}
          height={px - 8}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full rounded-full object-contain"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }
  return <IconTile icon={KIND_ICON[kind]} color={KIND_COLOR[kind]} size={size} className={className} />;
}

/** Punto en directo + "Actualizado hace …" (se actualiza solo). */
export function LiveIndicator({ asOf, stale, validating }: { asOf: number; stale: boolean; validating?: boolean }) {
  const { t, locale } = useI18n();
  const hosted = useHost() !== null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  if (hosted) return <span className="text-[13px] text-fg-muted">{t("Precios inventados, que no cambian", "Made-up prices that don’t change")}</span>;
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-fg-muted" aria-live="polite" suppressHydrationWarning>
      <span aria-hidden className={cn("live-dot", stale && "bg-warning! before:hidden")} />
      {stale
        ? t("Precios no actualizados: mostramos el último dato", "Prices are out of date: showing the latest we have")
        : validating
          ? t("Actualizando…", "Updating…")
          : `${t("Actualizado", "Updated")} ${formatTimeAgo(asOf, now, locale)}`}
    </span>
  );
}

/** Nota discreta sobre la fuente de los precios. */
export function MarketDisclaimer({ className }: { className?: string }) {
  const { t } = useI18n();
  const hosted = useHost() !== null;
  return (
    <p className={cn("px-1 text-xs leading-relaxed text-fg-subtle", className)}>
      {hosted
        ? t(
            "Aquí los precios son inventados y no salen de ningún mercado. Esta información no es asesoramiento financiero.",
            "The prices here are made up and don’t come from any market. This information is not financial advice.",
          )
        : t(
            "Precios de fuentes públicas de mercado (CoinGecko, Yahoo Finance, BCE); pueden llevar retraso. Esta información no es asesoramiento financiero.",
            "Prices come from public market sources (CoinGecko, Yahoo Finance, ECB) and may be delayed. This information is not financial advice.",
          )}
    </p>
  );
}

export function PnlPill({ cents, ratio, currency }: { cents: number; ratio: number | null; currency: string }) {
  const { locale } = useI18n();
  const dir = cents === 0 ? 0 : cents > 0 ? 1 : -1;
  return (
    <span
      className={cn(
        "money inline-flex h-6 items-center whitespace-nowrap rounded-pill px-2 text-xs font-semibold",
        dir === 0 ? "bg-surface-sunken text-fg-muted" : dir > 0 ? "bg-success/12 text-success-fg" : "bg-danger/12 text-danger-fg",
      )}
    >
      {ratio !== null && Number.isFinite(ratio) ? formatPercent(ratio, { digits: 1, locale }) : formatMoney(cents, currency, { signed: true, locale })}
    </span>
  );
}

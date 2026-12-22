import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { OWNER_LOGO_SRC } from "@/components/brand/logo";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import type { SlotView } from "../server";
import { SHARE_ANCHOR } from "../slot";
import { ArrowText } from "./arrow-text";
import { ShareArt } from "./share-art";

const linkClasses = "group flex flex-1 flex-col transition-[transform] duration-150 ease-out-quart active:scale-[0.99]";

/**
 * Última tarjeta de la rejilla: el hueco de los usuarios. Libre, invita a compartir un link; ocupado,
 * enseña el link de quien lo tiene y desde cuánto se le puede quitar. `slot` es null si no se pudo leer.
 */
export async function ShareTile({ slot, compact = false }: { slot: SlotView | null; compact?: boolean }) {
  const { t, locale } = await getI18n();
  const holder = slot?.holder ?? null;
  const bid = slot && formatMoney(slot.minBidCents, "EUR", { locale, trimZeros: true });
  const body = cn("flex flex-1 flex-col gap-1.5", compact ? "p-3 sm:p-4" : "p-5");
  const name = cn("font-display font-bold text-fg", compact ? "text-base leading-snug sm:text-lg" : "text-lg");
  const cta = "mt-auto pt-2 text-sm font-semibold text-brand-fg";
  const shareHref = `${routes.links}#${SHARE_ANCHOR}`;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface shadow-e1 transition-[box-shadow,border-color] duration-300 hover:border-brand-500/40 hover:shadow-e3">
      {holder ? (
        <>
          <a href={holder.url} target="_blank" rel="sponsored ugc nofollow noopener noreferrer" className={linkClasses}>
            <ShareArt className="border-b border-line">
              <span className="font-display text-3xl font-bold text-brand-800 sm:text-5xl">{holder.title.slice(0, 1).toUpperCase()}</span>
            </ShareArt>
            <span className={cn(body, "pb-0 sm:pb-0")}>
              <Badge size="sm" className="self-start">
                {slot?.mode === "demo" ? t("Vista previa", "Preview") : t("Publicidad", "Ad")}
              </Badge>
              <span className={cn(name, "line-clamp-2 [overflow-wrap:anywhere]")}>{holder.title}</span>
              <span className="flex items-center gap-1 text-sm text-fg-muted">
                <span className="truncate">{new URL(holder.url).hostname}</span>
                <ExternalLink className="size-3.5 shrink-0" />
              </span>
            </span>
          </a>
          <Link href={shareHref} className={cn(compact ? "px-3 pb-3 sm:px-4 sm:pb-4" : "px-5 pb-5", cta)}>
            <ArrowText>
              {holder.mine ? t("Es tu link", "It’s your link") : slot?.protectedUntil ? t("Protegido", "Protected") : t(`Puja desde ${bid}`, `Bid from ${bid}`)}
            </ArrowText>
          </Link>
        </>
      ) : (
        <Link href={shareHref} className={linkClasses}>
          <ShareArt className="border-b border-line">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo propio y pequeño: sin optimizador */}
            <img src={OWNER_LOGO_SRC} alt="" width={128} height={94} className="h-auto w-[62%]" />
          </ShareArt>
          <span className={body}>
            <span className={name}>{t("Comparte tus links", "Share your links")}</span>
            <span className={cta}>
              <ArrowText>{bid ? t(`Tu link desde ${bid}`, `Your link from ${bid}`) : t("Pon tu link", "Add your link")}</ArrowText>
            </span>
          </span>
        </Link>
      )}
    </div>
  );
}

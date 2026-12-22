import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { LINK_CATEGORIES, linkTexts, type InterestLink } from "../catalog";
import { ArrowText } from "./arrow-text";

interface LinksGridProps {
  links: InterestLink[];
  compact?: boolean;
  className?: string;
  /** Última tarjeta, tras los links (el hueco de los usuarios). */
  children?: ReactNode;
}

/** Tarjetas de los links de interés: logo oficial, nombre y para qué sirve. Llevan a la ficha de lectura. */
export async function LinksGrid({ links, compact = false, className, children }: LinksGridProps) {
  const { lang } = await getI18n();
  return (
    // Compacto (dashboard): 2 columnas ya en móvil para que no ocupe una pantalla por link.
    <ul className={cn("grid sm:grid-cols-2", compact ? "grid-cols-2 gap-3 sm:gap-4" : "grid-cols-1 gap-4 xl:grid-cols-2", className)}>
      {links.map((link) => {
        const { hook, tagline } = linkTexts(link, lang);
        return (
          <li key={link.slug} className="min-w-0">
            <Link
              href={`${routes.links}/${link.slug}`}
              className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface shadow-e1 transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-e3 active:scale-[0.99]"
            >
              <span className="relative block aspect-[1200/630] overflow-hidden border-b border-line" style={{ background: link.accent }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- logo oficial, local, sin optimizador */}
                <img
                  src={link.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </span>
              <span className={cn("flex flex-1 flex-col gap-1.5", compact ? "p-3 sm:p-4" : "p-5")}>
                <span className="flex items-center justify-between gap-2">
                  <span className={cn("truncate font-display font-bold text-fg", compact ? "text-base sm:text-lg" : "text-lg")}>{link.name}</span>
                  <Badge size="sm" className={cn(compact && "max-sm:hidden")}>
                    {LINK_CATEGORIES[link.category][lang]}
                  </Badge>
                </span>
                <span className={cn("text-sm text-fg-muted", compact && "max-sm:hidden")}>{tagline}</span>
                <span className="mt-auto pt-2 text-sm font-semibold text-brand-fg">
                  <ArrowText>{hook}</ArrowText>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
      {children && <li className="min-w-0">{children}</li>}
    </ul>
  );
}

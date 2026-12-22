"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";
import { TOOLS, toolUrl, type ToolId } from "../tools";

/** Pestañas de las herramientas. Son enlaces: cada una carga solo sus datos y se puede guardar o compartir. */
export function ToolNav({ active }: { active: ToolId }) {
  const { t, lang } = useI18n();
  const nav = useRef<HTMLElement>(null);

  // En el móvil no caben las cinco: la abierta tiene que quedar a la vista.
  useLayoutEffect(() => {
    const box = nav.current;
    const current = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && current) box.scrollLeft = current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2;
  }, [active]);

  return (
    <nav ref={nav} aria-label={t("Herramientas de Investor", "Investor tools")} className="no-scrollbar relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-2 py-1">
        {TOOLS.map(({ id, icon: Icon, label }) => (
          <li key={id}>
            <Link
              href={toolUrl(id)}
              scroll={false}
              aria-current={id === active ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center gap-2 rounded-pill border px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-quart active:scale-[0.97]",
                id === active ? "border-transparent bg-fg text-bg" : "border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg",
              )}
            >
              <Icon aria-hidden className="size-[18px]" />
              {label[lang]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

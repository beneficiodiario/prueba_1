import Link from "next/link";
import type { Lang, Translate } from "@/lib/i18n";
import { TOOLS, toolUrl } from "../tools";

/** Accesos a las herramientas de Investor desde Inversiones. Componente de servidor. */
export function InvestorTools({ t, lang }: { t: Translate; lang: Lang }) {
  return (
    <nav aria-label={t("Herramientas de Investor", "Investor tools")} className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-2 py-1">
        {TOOLS.map(({ id, icon: Icon, label }) => (
          <li key={id}>
            <Link
              href={toolUrl(id)}
              className="inline-flex h-11 items-center gap-2 rounded-pill border border-line bg-surface px-4 text-sm font-medium text-fg transition-[border-color,transform] duration-150 ease-out-quart hover:border-brand-500 active:scale-[0.97]"
            >
              <Icon aria-hidden className="size-[18px] text-brand-fg" />
              {label[lang]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

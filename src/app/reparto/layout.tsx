import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LanguageToggle } from "@/components/i18n/language-switch";
import { legalLinks } from "@/components/legal/legal-links";
import { ThemeToggle } from "@/components/shell/theme";
import { routes, site } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Sin «Eliminar tu cuenta»: quien abre el enlace no tiene por qué tener una. */
const links = legalLinks.filter((link) => link.href !== routes.legal.deleteAccount);

/**
 * Página que abre quien recibe un gasto dividido. Sin la cabecera ni el pie de la web: ha venido a ver
 * su parte, así que la invitación a probar la app va al final y en una línea. Aquí no hay anuncios.
 */
export default async function SharedSplitLayout({ children }: { children: ReactNode }) {
  const { t, lang } = await getI18n();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pb-[calc(var(--safe-bottom)+12px)] pt-[calc(var(--safe-top)+12px)]">
      <header className="flex h-12 items-center">
        <Link href={routes.home} aria-label={`${site.name}: ${t("inicio", "home")}`} className="-ml-1 mr-auto rounded-pill p-1">
          <Logo size={28} />
        </Link>
        <LanguageToggle />
        <ThemeToggle />
      </header>
      <main id="contenido" className="flex-1 py-6 sm:py-10">
        {children}
      </main>
      <footer className="flex flex-col items-center gap-1 pt-4 text-center text-sm text-fg-muted">
        <p>
          {t("¿Repartes gastos a menudo?", "Do you often split bills?")}{" "}
          <Link href={routes.guides.splits} className="inline-block py-1 font-medium text-brand-fg underline-offset-4 hover:underline">
            {t(`Hazlo gratis con ${site.name}`, `Do it for free with ${site.name}`)}
          </Link>
        </p>
        <nav aria-label={t("Información legal", "Legal information")}>
          <ul className="flex flex-wrap justify-center gap-x-1 text-[13px] text-fg-subtle">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="inline-flex min-h-11 items-center rounded-pill px-2 transition-colors hover:text-fg">
                  {link.label[lang]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    </div>
  );
}

"use client";

import { TriangleAlert } from "lucide-react";
import { Logo, OwnerMark } from "@/components/brand/logo";
import { useI18n } from "@/components/i18n/provider";
import { articleLinks } from "@/components/marketing/article-links";
import { calculatorLinks } from "@/components/marketing/calculator-links";
import { sectionIds } from "@/components/marketing/content";
import { guideLinks } from "@/components/marketing/guide-links";
import { ReferralLink } from "@/components/marketing/referral-link";
import { cn } from "@/lib/cn";
import { legal, routes, site, social } from "@/lib/site";
import { CookiePreferencesButton } from "./cookie-preferences-button";
import { legalLinks } from "./legal-links";

/**
 * Pie de página público, con la misma estructura que el de beneficiodiario.com:
 * marca y canal, columnas de enlaces, aviso, enlaces legales y firma.
 */

const appLinks = [
  ...guideLinks,
  { href: routes.demo, label: { es: "Demo sin registro", en: "Demo without an account" } },
  { href: `/#${sectionIds.allFeatures}`, label: { es: "Todas las funciones", en: "All features" } },
  { href: "/#como-funciona", label: { es: "Cómo funciona", en: "How it works" } },
  { href: "/#privacidad", label: { es: "Privacidad y seguridad", en: "Privacy and security" } },
  { href: "/#preguntas", label: { es: "Preguntas frecuentes", en: "FAQ" } },
] as const;

const accountLinks = [
  { href: routes.register, label: { es: "Crear cuenta", en: "Create account" } },
  { href: routes.login, label: { es: "Entrar", en: "Sign in" } },
] as const;

const communityLinks = [
  { href: social.telegram, label: "Telegram" },
  { href: social.instagram, label: "Instagram" },
  { href: social.youtube, label: "YouTube" },
  { href: legal.ownerUrl, label: "beneficiodiario.com" },
] as const;

const linkClass =
  "inline-flex min-h-11 items-center text-sm text-fg-muted transition-colors duration-200 hover:text-brand-fg sm:min-h-8";
const headingClass = "font-display text-xs font-bold uppercase tracking-[0.1em] text-fg";

/** Firma de BeneficioDiario: logo y línea de derechos. */
export function SignatureLine({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <p className={cn("flex items-center gap-2", className)}>
      <OwnerMark size={18} />
      <span>
        © {new Date().getFullYear()} {legal.ownerName}. {t("Todos los derechos reservados.", "All rights reserved.")}
      </span>
    </p>
  );
}

/** Pie de página público. Reutilizable en cualquier zona. */
export function SiteFooter({ className }: { className?: string }) {
  const { t, lang } = useI18n();
  return (
    <footer className={cn("relative border-t border-line bg-bg-subtle", className)}>
      <div className="mx-auto w-full max-w-6xl px-4 pt-14 pb-[calc(var(--safe-bottom)+32px)] sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
          <div className="col-span-2 max-w-sm lg:col-span-1">
            <ReferralLink href={routes.home} aria-label={t(`${site.name}, inicio`, `${site.name}, home`)} className="inline-flex rounded-xl">
              <Logo size={32} />
            </ReferralLink>
            <p className="mt-4 text-sm leading-relaxed text-fg-muted">
              {t(
                "Gastos, ingresos e inversiones en un solo sitio. Gratis y sin rastreadores.",
                "Expenses, income and investments in one place. Free, with no trackers.",
              )}
            </p>
            <p className="mt-3 text-sm text-fg-muted">
              {t("Una app de", "An app by")}{" "}
              <a href={legal.ownerUrl} rel="noopener" className="font-display font-bold text-fg">
                Beneficio<span className="text-brand-fg">Diario</span>
              </a>
            </p>
            <a
              href={social.youtube}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-pill bg-[#cc0000] px-5 font-display text-sm font-bold text-white transition-transform duration-200 hover:-translate-y-0.5"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-4 fill-current">
                <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.500 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.600 15.600V8.4l6.200 3.600-6.200 3.600Z" />
              </svg>
              {social.youtubeHandle}
            </a>
          </div>

          <nav aria-label={t("Producto", "Product")}>
            <h2 className={headingClass}>{t("Producto", "Product")}</h2>
            <ul className="mt-3">
              {appLinks.map((l) => (
                <li key={l.href}>
                  <ReferralLink href={l.href} className={linkClass}>
                    {l.label[lang]}
                  </ReferralLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="space-y-8">
            <nav aria-label={t("Cuenta", "Account")}>
              <h2 className={headingClass}>{t("Tu cuenta", "Your account")}</h2>
              <ul className="mt-3">
                {accountLinks.map((l) => (
                  <li key={l.href}>
                    <ReferralLink href={l.href} className={linkClass}>
                      {l.label[lang]}
                    </ReferralLink>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label={t("Calculadoras", "Calculators")}>
              <h2 className={headingClass}>{t("Calculadoras", "Calculators")}</h2>
              <ul className="mt-3">
                {calculatorLinks.map((l) => (
                  <li key={l.href}>
                    <ReferralLink href={l.href} className={linkClass}>
                      {l.label[lang]}
                    </ReferralLink>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="space-y-8">
            <nav aria-label={t("Bancos y guías", "Banks and guides")}>
              <h2 className={headingClass}>{t("Bancos y guías", "Banks and guides")}</h2>
              <ul className="mt-3">
                {articleLinks.map((l) => (
                  <li key={l.href}>
                    <ReferralLink href={l.href} className={linkClass}>
                      {l.label[lang]}
                    </ReferralLink>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label={t("Comunidad", "Community")}>
              <h2 className={headingClass}>{t("Comunidad", "Community")}</h2>
              <ul className="mt-3">
                {communityLinks.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <nav aria-label={t("Información legal", "Legal information")}>
            <h2 className={headingClass}>Legal</h2>
            <ul className="mt-3">
              {legalLinks.map((l) => (
                <li key={l.href}>
                  <ReferralLink href={l.href} className={linkClass}>
                    {l.label[lang]}
                  </ReferralLink>
                </li>
              ))}
              <li>
                <CookiePreferencesButton className={linkClass} />
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 rounded-card border border-warning/25 bg-warning/6 p-4 sm:p-5">
          <p className="flex gap-3 text-xs leading-relaxed text-fg-muted">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-fg" />
            <span>
              {t(
                `${site.name} es una herramienta de registro y consulta de ${legal.ownerName}, con fines informativos. No es asesoramiento financiero, de inversión ni fiscal: toda inversión conlleva riesgo y puedes perder parte o la totalidad de tu capital.`,
                `${site.name} is a recording and tracking tool by ${legal.ownerName}, for information purposes only. It is not financial, investment or tax advice: all investments carry risk and you may lose some or all of your capital.`,
              )}
            </span>
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-3 border-t border-line pt-6 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <SignatureLine />
          <p>
            {t("Contacto:", "Contact:")}{" "}
            <a href={`mailto:${legal.email}`} className="break-all hover:text-brand-fg">
              {legal.email}
            </a>
            {" · "}
            <a href="/sitemap.xml" className="hover:text-brand-fg">
              Sitemap
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

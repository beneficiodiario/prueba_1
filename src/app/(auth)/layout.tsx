import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getI18n } from "@/server/i18n";
import { LanguageToggle } from "@/components/i18n/language-switch";
import { Logo } from "@/components/brand/logo";
import { SignatureLine } from "@/components/legal/site-footer";
import { FlowWave } from "@/components/charts";
import { ReferralLink } from "@/components/marketing/referral-link";
import { DeviceReset } from "@/features/device/components/device-reset";
import { routes, site } from "@/lib/site";

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

const LEGAL_LINKS = [
  { href: routes.legal.terms, label: { es: "Términos", en: "Terms" } },
  { href: routes.legal.privacy, label: { es: "Privacidad", en: "Privacy" } },
  { href: routes.legal.cookies, label: { es: "Cookies", en: "Cookies" } },
  { href: routes.legal.notice, label: { es: "Aviso legal", en: "Legal notice" } },
] as const;

/**
 * Pantallas de acceso: formulario a un lado y panel de marca (río animado) al otro en escritorio;
 * en móvil, una sola columna compacta con el logo arriba.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const { t, lang } = await getI18n();
  return (
    <div className="relative grid min-h-dvh w-full overflow-x-clip bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
      <DeviceReset />
      {/* Columna del formulario */}
      <div className="relative flex min-h-dvh flex-col px-4 pb-[calc(var(--safe-bottom)+12px)] pt-[calc(var(--safe-top)+16px)] sm:px-8 lg:px-12">
        {/* Ola sutil solo en móvil: el detalle de marca sin ocupar espacio. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 rotate-180 opacity-30 lg:hidden">
          <FlowWave intensity={0.35} className="size-full" />
        </div>
        <header className="relative flex h-12 items-center">
          <ReferralLink href={routes.home} aria-label={`${site.name}: ${t("inicio", "home")}`} className="-ml-1 rounded-pill p-1">
            <Logo size={30} />
          </ReferralLink>
          <LanguageToggle className="ml-auto" />
        </header>

        <main id="contenido" className="relative flex flex-1 items-start justify-center pb-8 pt-8 sm:items-center sm:pt-10">
          <div className="w-full max-w-[420px] animate-rise">{children}</div>
        </main>

        <footer className="relative">
          <nav aria-label={t("Información legal", "Legal information")}>
            <ul className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0 text-[13px] text-fg-subtle lg:justify-start">
              {LEGAL_LINKS.map((link) => (
                <li key={link.href}>
                  <ReferralLink
                    href={link.href}
                    className="inline-flex min-h-11 items-center rounded-pill px-2 transition-colors hover:text-fg"
                  >
                    {link.label[lang]}
                  </ReferralLink>
                </li>
              ))}
            </ul>
          </nav>
          <SignatureLine className="justify-center pb-1 text-[13px] text-fg-subtle lg:justify-start lg:px-2" />
        </footer>
      </div>

      {/* Panel de marca (solo escritorio) */}
      <aside
        aria-label={t(`Qué es ${site.name}`, `What ${site.name} is`)}
        className="sticky top-0 m-3 hidden h-[calc(100dvh-1.5rem)] overflow-hidden rounded-blob text-white lg:flex lg:flex-col"
        style={{
          backgroundImage:
            "radial-gradient(120% 80% at 85% 0%, rgb(34 211 238 / 0.45), transparent 55%), linear-gradient(160deg, var(--brand-700) 0%, var(--brand-900) 52%, var(--brand-950) 100%)",
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none orb absolute -right-40 -top-40 size-[512px] text-brand-400/32 animate-blob"
        />
        <div className="relative z-10 flex flex-1 flex-col justify-center px-12 xl:px-16">
          <p className="font-display text-base font-semibold text-brand-200">{site.name} · {t("una app de", "an app by")} BeneficioDiario</p>
          <h2 className="mt-3 max-w-[14ch] font-display text-5xl font-extrabold leading-[1.02] tracking-[-0.04em] xl:text-6xl">
            {t("Tu dinero, en un solo flujo.", "Your money, in a single flow.")}
          </h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-white/80">
            {t("Apunta gastos en segundos, escanea tus tickets y sigue tus inversiones y wallets. Todo en un mismo sitio, sin hojas de cálculo.", "Log expenses in seconds, scan your receipts and follow your investments and wallets. All in one place, no spreadsheets.")}
          </p>
        </div>
        <FlowWave intensity={0.85} className="relative h-[38%] min-h-56 w-full" />
      </aside>
    </div>
  );
}

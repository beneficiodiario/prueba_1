import { Check } from "lucide-react";
import { buttonClasses } from "@/components/ui";
import { translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { sectionIds } from "./content";
import { landingContent } from "./content-i18n";
import { PhoneDemo } from "./phone-demo";
import { ReferralLink } from "./referral-link";

const TRUST = {
  es: ["Gratis", "App sin anuncios ni rastreadores", "Wallets en solo lectura"],
  en: ["Free", "No ads or trackers in the app", "Read-only wallets"],
} as const;

/** Fondo de la referencia: rejilla de 64 px con máscara radial y orbes de marca difuminados. */
export function Backdrop({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className}`}>
      <div className="grid-bg mask-radial absolute inset-0" />
      <div className="orb animate-blob absolute -top-56 -left-52 size-[640px] text-brand-400/40 sm:size-[840px] dark:text-brand-500/28" />
      <div className="orb animate-blob absolute top-[12%] -right-60 size-[600px] text-brand-700/34 [animation-delay:-6s] sm:size-[800px] dark:text-brand-700/42" />
    </div>
  );
}

export function Hero({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const { heroCopy } = landingContent(lang);
  const title = heroCopy.title;
  const cut = title.lastIndexOf(" ");
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      <Backdrop />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-14 px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:grid-cols-[1.08fr_0.92fr] lg:gap-10 lg:px-8 lg:pt-16 lg:pb-28">
        <div className="max-w-2xl">
          <h1
            id="hero-title"
            className="animate-rise font-display text-[44px] leading-[0.98] font-extrabold tracking-[-0.045em] text-fg min-[400px]:text-5xl sm:text-6xl lg:text-[76px]"
          >
            {title.slice(0, cut)} <span className="text-gradient">{title.slice(cut + 1)}</span>
          </h1>
          <p className="animate-rise mt-6 max-w-xl text-lg leading-relaxed text-fg-muted [animation-delay:120ms] sm:text-xl">
            {heroCopy.lead}
          </p>
          <div className="animate-rise mt-8 flex flex-col gap-3 [animation-delay:240ms] min-[440px]:flex-row">
            <ReferralLink href={routes.register} className={buttonClasses({ size: "lg" })}>
              {t("Crear cuenta gratis", "Create a free account")}
            </ReferralLink>
            <a href={`#${sectionIds.how}`} className={buttonClasses({ size: "lg", variant: "secondary" })}>
              {t("Ver cómo funciona", "See how it works")}
            </a>
          </div>
          <ul className="animate-rise mt-7 flex flex-wrap gap-x-5 gap-y-2 [animation-delay:360ms]">
            {TRUST[lang].map((point) => (
              <li key={point} className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted">
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-success/14 text-success-fg">
                  <Check aria-hidden className="size-3" strokeWidth={3} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative">
          <PhoneDemo />
        </div>
      </div>
    </section>
  );
}

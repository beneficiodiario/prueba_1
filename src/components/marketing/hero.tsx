import { ArrowRight, Check } from "lucide-react";
import { translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { landingContent } from "./content-i18n";
import { HeroActions } from "./hero-actions";
import { PhoneDemo } from "./phone-demo";
import { ReferralLink } from "./referral-link";

const TRUST = {
  es: ["Gratis", "App sin rastreadores", "Wallets en solo lectura"],
  en: ["Free", "No trackers in the app", "Read-only wallets"],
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
          <div className="animate-rise mt-8 flex flex-col gap-3 [animation-delay:240ms] min-[440px]:flex-row min-[440px]:flex-wrap">
            <HeroActions />
          </div>
          <ReferralLink
            href={routes.demo}
            className="animate-rise mt-4 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand-fg underline-offset-4 [animation-delay:300ms] hover:underline"
          >
            {t("Probar la demo sin crear cuenta", "Try the demo without an account")}
            <ArrowRight aria-hidden className="size-4" />
          </ReferralLink>
          <ul className="animate-rise mt-4 flex flex-wrap gap-x-5 gap-y-2 [animation-delay:360ms]">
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

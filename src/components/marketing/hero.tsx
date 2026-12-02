import Link from "next/link";
import { Check } from "lucide-react";
import { buttonClasses } from "@/components/ui";
import { routes } from "@/lib/site";
import { heroCopy, sectionIds } from "./content";
import { PhoneDemo } from "./phone-demo";

const TRUST = ["Gratis", "Sin anuncios ni rastreadores", "Wallets en solo lectura"] as const;

/** Fondo de la referencia: rejilla de 64 px con máscara radial y orbes de marca difuminados. */
export function Backdrop({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 -z-10 overflow-hidden ${className}`}>
      <div className="grid-bg mask-radial absolute inset-0" />
      <div className="animate-blob absolute -top-32 -left-24 size-[420px] bg-brand-400/30 blur-[100px] sm:size-[560px] dark:bg-brand-500/20" />
      <div className="animate-blob absolute top-[30%] -right-32 size-[380px] bg-brand-700/25 blur-[110px] [animation-delay:-6s] sm:size-[520px] dark:bg-brand-700/30" />
    </div>
  );
}

export function Hero() {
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
          <div className="animate-rise mt-8 flex flex-col gap-3 [animation-delay:240ms] min-[400px]:flex-row">
            <Link href={routes.register} className={buttonClasses({ size: "lg" })}>
              Crear cuenta gratis
            </Link>
            <a href={`#${sectionIds.how}`} className={buttonClasses({ size: "lg", variant: "secondary" })}>
              Ver cómo funciona
            </a>
          </div>
          <ul className="animate-rise mt-7 flex flex-wrap gap-x-5 gap-y-2 [animation-delay:360ms]">
            {TRUST.map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted">
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-success/14 text-success-fg">
                  <Check aria-hidden className="size-3" strokeWidth={3} />
                </span>
                {t}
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

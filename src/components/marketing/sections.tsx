import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  EyeOff,
  Cookie,
  LineChart,
  MapPinOff,
  ScanLine,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { FlowWave } from "@/components/charts";
import { IconTile, buttonClasses } from "@/components/ui";
import { plansOnSale } from "@/features/plans/access";
import { PlanCards } from "@/features/plans/components/plan-cards";
import { cn } from "@/lib/cn";
import { LegalEmail } from "@/components/legal/legal-document";
import { walletNetworks } from "@/components/legal/legal-data";
import { translator, type Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { sectionIds } from "./content";
import { landingContent } from "./content-i18n";
import { guidesFor } from "./guides";
import { InvestDemo } from "./invest-demo";
import { ReceiptDemo } from "./receipt-demo";
import { ReferralLink } from "./referral-link";
import { Reveal } from "./reveal";
import { WalletDemo } from "./wallet-demo";

function SectionHeading({ id, title, children, className }: { id: string; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <h2 id={id} className="font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] text-fg sm:text-5xl">
        {title}
      </h2>
      {children && <p className="mt-4 text-lg leading-relaxed text-fg-muted">{children}</p>}
    </div>
  );
}

/* ───────────────────────── Funciones ───────────────────────── */

const featureDetails = (lang: Lang) => [
  {
    icon: ScanLine,
    color: "#00B4D8",
    bullets: {
      es: [
        "Propone comercio, importe, fecha y categoría; tú revisas y guardas",
        "La foto no sale de tu móvil hasta que guardas el gasto (o activas la lectura con IA)",
        "Lectura con IA más precisa, solo si la activas",
      ],
      en: [
        "Suggests merchant, amount, date and category; you check and save",
        "The photo does not leave your phone until you save the expense (or turn on AI reading)",
        "More accurate AI reading, only if you turn it on",
      ],
    },
    demo: <ReceiptDemo />,
  },
  {
    icon: TrendingUp,
    color: "#10B981",
    bullets: {
      es: [
        "Criptomonedas, acciones y ETF en la misma cartera",
        "Valor actual y rentabilidad de cada compra",
        "Todo en euros, aunque el activo cotice en otra divisa",
      ],
      en: [
        "Crypto, shares and ETFs in the same portfolio",
        "Current value and return on every purchase",
        "Everything in euros, even if the asset trades in another currency",
      ],
    },
    demo: <InvestDemo />,
  },
  {
    icon: Wallet,
    color: "#6366F1",
    bullets: {
      es: [
        "Ledger, Trezor, MetaMask o la wallet de un exchange",
        "Solo la dirección pública o la xpub, nada más",
        `${walletNetworks.length} redes: Bitcoin, Ethereum, Solana, XRP, Tron y más`,
      ],
      en: [
        "Ledger, Trezor, MetaMask or an exchange wallet",
        "Just the public address or the xpub, nothing else",
        `${walletNetworks.length} networks: Bitcoin, Ethereum, Solana, XRP, Tron and more`,
      ],
    },
    demo: <WalletDemo lang={lang} />,
  },
];

export function Features({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const { pillars } = landingContent(lang);
  const details = featureDetails(lang);
  return (
    <section aria-labelledby="funciones-title" id={sectionIds.features} className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading id="funciones-title" title={t("Tres cosas, muy bien hechas", "Three things, done really well")}>
          {t(
            `Sin hojas de cálculo ni apuntes a medias: ${site.name} se encarga de la parte pesada y tú solo miras el resultado.`,
            `No spreadsheets, no half-finished notes: ${site.name} does the heavy lifting and you just look at the result.`,
          )}
        </SectionHeading>

        <div className="mt-16 flex flex-col gap-24 sm:gap-28">
          {pillars.map((p, i) => {
            const d = details[i];
            const flip = i % 2 === 1;
            return (
              <article key={p.title} className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
                <div className={cn("max-w-xl", flip && "lg:order-2")}>
                  <IconTile icon={d.icon} color={d.color} size="lg" />
                  <h3 className="mt-5 font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-fg sm:text-4xl">
                    {p.title}
                  </h3>
                  <p className="mt-3 text-lg leading-relaxed text-fg-muted">{p.summary}</p>
                  <ul className="mt-6 flex flex-col gap-3">
                    {d.bullets[lang].map((b) => (
                      <li key={b} className="flex gap-3 text-[15px] text-fg">
                        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-500/14 text-brand-fg">
                          <Check aria-hidden className="size-3" strokeWidth={3} />
                        </span>
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
                <Reveal className={cn("flex justify-center", flip && "lg:order-1")}>
                  <div className="relative flex w-full justify-center rounded-[36px] bg-surface-2 px-3 py-8 ring-1 ring-line sm:px-8 sm:py-10">
                    {d.demo}
                  </div>
                </Reveal>
              </article>
            );
          })}
        </div>

        <nav aria-labelledby="guias-title" className="mt-24 border-t border-line pt-10">
          <h3 id="guias-title" className="font-display text-2xl font-bold tracking-tight text-fg">
            {t("Mira cada función con detalle", "See each feature in detail")}
          </h3>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2">
            {guidesFor(lang).map((guide) => (
              <li key={guide.path}>
                <ReferralLink
                  href={guide.path}
                  className="block h-full rounded-card border border-line bg-surface p-5 transition-colors duration-300 hover:border-brand-500"
                >
                  <span className="font-display text-lg font-semibold text-fg">{guide.label}</span>
                  <span className="mt-1.5 block text-[15px] leading-relaxed text-fg-muted">{guide.description}</span>
                </ReferralLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}

/* ───────────────────────── Cómo funciona ───────────────────────── */

export function HowItWorks({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const { steps } = landingContent(lang);
  return (
    <section
      aria-labelledby="como-title"
      id={sectionIds.how}
      className="relative scroll-mt-24 overflow-hidden border-y border-line bg-bg-subtle py-20 sm:py-28"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading id="como-title" title={t("Cómo funciona", "How it works")}>
          {t(
            "Tres pasos. El primero lleva un minuto; el resto lo haces cuando te venga bien.",
            "Three steps. The first takes a minute; do the rest whenever it suits you.",
          )}
        </SectionHeading>
        <ol className="relative mt-14 grid gap-5 lg:grid-cols-3 lg:gap-6">
          <svg
            aria-hidden
            viewBox="0 0 1000 40"
            preserveAspectRatio="none"
            className="absolute top-[34px] right-[12%] left-[12%] hidden h-10 w-[76%] lg:block"
          >
            <path
              d="M0 20 Q 125 0 250 20 T 500 20 T 750 20 T 1000 20"
              fill="none"
              stroke="var(--brand-500)"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeDasharray="2 10"
              strokeLinecap="round"
            />
          </svg>
          {steps.map((s, i) => (
            <li key={s.title} className="relative rounded-blob border border-line bg-surface p-6 shadow-e2">
              <span className="bg-brand-gradient money relative inline-flex size-[54px] items-center justify-center rounded-full text-2xl font-extrabold text-white shadow-glow ring-[6px] ring-bg-subtle">
                {i + 1}
              </span>
              <h3 className="mt-5 font-display text-2xl font-bold tracking-[-0.025em] text-fg">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ───────────────────────── Precios ───────────────────────── */

export function Pricing({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const onSale = plansOnSale();
  return (
    <section aria-labelledby="precios-title" id={sectionIds.pricing} className="scroll-mt-24 pt-20 sm:pt-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading id="precios-title" title={onSale ? t("Empieza gratis", "Start for free") : t("Hoy, todo gratis y sin límites", "Today, everything free and unlimited")}>
          {onSale
            ? t("El plan gratis no caduca. Si un día se te queda corto, los demás se pagan una vez al año.", "The free plan doesn’t expire. If you ever outgrow it, the others are paid once a year.")
            : t(
                "Usa todo lo que hay sin contar cuentas ni tickets. Cuando añadamos funciones extra, llegarán dos planes más.",
                "Use everything there is without counting accounts or receipts. When we add extra features, two more plans will arrive.",
              )}
        </SectionHeading>
        <div className="mt-12">
          <PlanCards
            lang={lang}
            onSale={onSale}
            showInvestor={onSale}
            actions={{
              free: (
                <ReferralLink href={routes.register} className={buttonClasses({ size: "lg", fullWidth: true })}>
                  {t("Crear cuenta gratis", "Create a free account")}
                </ReferralLink>
              ),
              investor: (
                <ReferralLink href={routes.plan} className={buttonClasses({ size: "lg", variant: "secondary", fullWidth: true })}>
                  {t("Elegir Investor", "Choose Investor")}
                  <ArrowRight aria-hidden />
                </ReferralLink>
              ),
            }}
          />
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── Privacidad ───────────────────────── */

const PRIVACY_ICONS = [Smartphone, Cookie, MapPinOff, EyeOff, LineChart, Download] as const;

export function PrivacySection({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const { privacyPoints } = landingContent(lang);
  return (
    <section aria-labelledby="privacidad-title" id={sectionIds.privacy} className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative isolate overflow-hidden rounded-[36px] bg-[#07111f] px-5 py-12 text-white shadow-e4 ring-1 ring-white/10 sm:rounded-[44px] sm:px-10 sm:py-16 lg:px-14">
          <FlowWave className="absolute inset-x-0 bottom-0 -z-10 h-40 opacity-50" intensity={0.5} />
          <div aria-hidden className="orb absolute -top-52 -right-32 -z-10 size-[680px] text-brand-500/26" />
          <div className="max-w-2xl">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-white/10 text-cyan-300 ring-1 ring-white/15">
              <ShieldCheck aria-hidden className="size-7" />
            </span>
            <h2
              id="privacidad-title"
              className="mt-6 font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl"
            >
              {t("Tu dinero es asunto tuyo", "Your money is your business")}
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-300">
              {t(
                `La privacidad no es una casilla en los ajustes: está en cómo está hecho ${site.name}. Esto es lo que pasa, en concreto, con tus datos.`,
                `Privacy is not a checkbox in the settings: it is in how ${site.name} is built. Here is exactly what happens to your data.`,
              )}
            </p>
          </div>
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {privacyPoints.map((p, i) => {
              const Icon = PRIVACY_ICONS[i] ?? ShieldCheck;
              return (
                <li key={p.title} className="rounded-card bg-white/[0.06] p-5 ring-1 ring-white/10 backdrop-blur-sm">
                  <Icon aria-hidden className="size-6 text-cyan-300" strokeWidth={2} />
                  <h3 className="mt-3 font-display text-lg font-bold">{p.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-300">{p.body}</p>
                </li>
              );
            })}
          </ul>
          <p className="mt-10 text-[15px] text-slate-300">
            {t("Todos los detalles, con nombres y plazos, en la", "All the details, with names and time limits, are in the")}{" "}
            <Link href={routes.legal.privacy} className="font-semibold text-cyan-300 underline underline-offset-4 hover:text-cyan-200">
              {t("política de privacidad", "privacy policy")}
            </Link>
            .
          </p>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── Preguntas ───────────────────────── */

export function Faq({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const { faq } = landingContent(lang);
  return (
    <section aria-labelledby="preguntas-title" id={sectionIds.faq} className="scroll-mt-24 pb-20 sm:pb-28">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-8">
        <div>
          <SectionHeading id="preguntas-title" title={t("Preguntas frecuentes", "Frequently asked questions")} />
          <p className="mt-4 text-lg leading-relaxed text-fg-muted">
            {t("¿Te queda alguna duda? Escríbenos a", "Still have a question? Write to us at")} <LegalEmail />.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {faq.map((item) => (
            <details
              key={item.question}
              className="group rounded-card border border-line bg-surface shadow-e1 transition-[box-shadow,border-color] duration-300 open:border-line-strong open:shadow-e3"
            >
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 px-5 py-4 font-display text-[17px] font-semibold text-fg [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{item.question}</span>
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-fg-muted transition-transform duration-300 ease-out-expo group-open:rotate-180 group-open:bg-brand-500/14 group-open:text-brand-fg">
                  <ChevronDown aria-hidden className="size-[18px]" />
                </span>
              </summary>
              <p className="animate-rise px-5 pb-5 text-[15px] leading-relaxed text-fg-muted">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── Llamada final ───────────────────────── */

/** `next`: a dónde llevar al entrar o al crear la cuenta. */
export function FinalCta({ lang, next }: { lang: Lang; next?: string }) {
  const t = translator(lang);
  const after = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <section aria-labelledby="cta-title" className="pb-20 sm:pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="bg-brand-gradient relative isolate overflow-hidden rounded-[36px] px-6 py-14 text-center text-white shadow-glow-lg sm:rounded-[44px] sm:px-10 sm:py-20">
          <FlowWave className="absolute inset-x-0 bottom-0 -z-10 h-48 opacity-60" intensity={0.8} />
          <div aria-hidden className="grid-bg absolute inset-0 -z-10 opacity-40 mask-radial" />
          <h2 id="cta-title" className="mx-auto max-w-2xl font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
            {t("Mira tu dinero moverse, por fin con calma", "Watch your money move, calmly at last")}
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/85">
            {t(
              "Crea tu cuenta gratis y apunta tu primer gasto con una foto del ticket.",
              "Create your free account and log your first expense with a photo of the receipt.",
            )}
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 min-[400px]:flex-row">
            <ReferralLink
              href={`${routes.register}${after}`}
              className="inline-flex h-14 items-center justify-center rounded-[18px] bg-white px-7 font-display text-base font-semibold text-brand-800 shadow-e3 transition-transform duration-300 ease-out-expo hover:-translate-y-0.5 active:scale-[0.97]"
            >
              {t("Crear cuenta gratis", "Create a free account")}
            </ReferralLink>
            <ReferralLink
              href={`${routes.login}${after}`}
              className="inline-flex h-14 items-center justify-center rounded-[18px] px-7 font-display text-base font-semibold text-white ring-1 ring-white/40 transition-colors duration-300 hover:bg-white/10"
            >
              {t("Ya tengo cuenta", "I already have an account")}
            </ReferralLink>
          </div>
          <ReferralLink href={routes.demo} className="mt-4 inline-flex min-h-11 items-center text-[15px] font-medium text-white underline underline-offset-4">
            {t("O prueba antes la demo, sin cuenta", "Or try the demo first, no account needed")}
          </ReferralLink>
        </div>
      </div>
    </section>
  );
}


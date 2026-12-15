import type { ReactNode } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  Download,
  EyeOff,
  LineChart,
  MapPinOff,
  Megaphone,
  ScanLine,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { FlowWave } from "@/components/charts";
import { IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LegalEmail } from "@/components/legal/legal-document";
import { walletNetworks } from "@/components/legal/legal-data";
import { routes, site } from "@/lib/site";
import { guides } from "./guides";
import { faq, pillars, privacyPoints, sectionIds, steps } from "./content";
import { InvestDemo } from "./invest-demo";
import { ReceiptDemo } from "./receipt-demo";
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

const FEATURE_DETAILS = [
  {
    icon: ScanLine,
    color: "#00B4D8",
    bullets: [
      "Propone comercio, importe, fecha y categoría; tú revisas y guardas",
      "La foto no sale de tu móvil hasta que guardas el gasto (o activas la lectura con IA)",
      "Lectura con IA más precisa, solo si la activas",
    ],
    demo: <ReceiptDemo />,
  },
  {
    icon: TrendingUp,
    color: "#10B981",
    bullets: [
      "Criptomonedas, acciones y ETF en la misma cartera",
      "Valor actual y rentabilidad de cada compra",
      "Todo en euros, aunque el activo cotice en otra divisa",
    ],
    demo: <InvestDemo />,
  },
  {
    icon: Wallet,
    color: "#6366F1",
    bullets: [
      "Ledger, Trezor, MetaMask o la wallet de un exchange",
      "Solo la dirección pública o la xpub, nada más",
      `${walletNetworks.length} redes: Bitcoin, Ethereum, Solana, XRP, Tron y más`,
    ],
    demo: <WalletDemo />,
  },
] as const;

export function Features() {
  return (
    <section aria-labelledby="funciones-title" id={sectionIds.features} className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading id="funciones-title" title="Tres cosas, muy bien hechas">
          Sin hojas de cálculo ni apuntes a medias: {site.name} se encarga de la parte pesada y tú solo miras el
          resultado.
        </SectionHeading>

        <div className="mt-16 flex flex-col gap-24 sm:gap-28">
          {pillars.map((p, i) => {
            const d = FEATURE_DETAILS[i];
            const flip = i % 2 === 1;
            return (
              <article key={p.title} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                <div className={cn("max-w-xl", flip && "lg:order-2")}>
                  <IconTile icon={d.icon} color={d.color} size="lg" />
                  <h3 className="mt-5 font-display text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-fg sm:text-4xl">
                    {p.title}
                  </h3>
                  <p className="mt-3 text-lg leading-relaxed text-fg-muted">{p.summary}</p>
                  <ul className="mt-6 flex flex-col gap-3">
                    {d.bullets.map((b) => (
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
            Mira cada función con detalle
          </h3>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2">
            {guides.map((guide) => (
              <li key={guide.path}>
                <Link
                  href={guide.path}
                  className="block h-full rounded-card border border-line bg-surface p-5 transition-colors duration-300 hover:border-brand-500"
                >
                  <span className="font-display text-lg font-semibold text-fg">{guide.label}</span>
                  <span className="mt-1.5 block text-[15px] leading-relaxed text-fg-muted">{guide.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}

/* ───────────────────────── Cómo funciona ───────────────────────── */

export function HowItWorks() {
  return (
    <section
      aria-labelledby="como-title"
      id={sectionIds.how}
      className="relative scroll-mt-24 overflow-hidden border-y border-line bg-bg-subtle py-20 sm:py-28"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading id="como-title" title="Cómo funciona">
          Tres pasos. El primero lleva un minuto; el resto lo haces cuando te venga bien.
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

/* ───────────────────────── Privacidad ───────────────────────── */

const PRIVACY_ICONS = [Smartphone, Megaphone, MapPinOff, EyeOff, LineChart, Download] as const;

export function PrivacySection() {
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
              Tu dinero es asunto tuyo
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-300">
              La privacidad no es una casilla en los ajustes: está en cómo está hecho {site.name}. Esto es lo que pasa,
              en concreto, con tus datos.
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
            Todos los detalles, con nombres y plazos, en la{" "}
            <Link href={routes.legal.privacy} className="font-semibold text-cyan-300 underline underline-offset-4 hover:text-cyan-200">
              política de privacidad
            </Link>
            .
          </p>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── Preguntas ───────────────────────── */

export function Faq() {
  return (
    <section aria-labelledby="preguntas-title" id={sectionIds.faq} className="scroll-mt-24 pb-20 sm:pb-28">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-8">
        <div>
          <SectionHeading id="preguntas-title" title="Preguntas frecuentes" />
          <p className="mt-4 text-lg leading-relaxed text-fg-muted">
            ¿Te queda alguna duda? Escríbenos a <LegalEmail />.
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

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="pb-20 sm:pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="bg-brand-gradient relative isolate overflow-hidden rounded-[36px] px-6 py-14 text-center text-white shadow-glow-lg sm:rounded-[44px] sm:px-10 sm:py-20">
          <FlowWave className="absolute inset-x-0 bottom-0 -z-10 h-48 opacity-60" intensity={0.8} />
          <div aria-hidden className="grid-bg absolute inset-0 -z-10 opacity-40 mask-radial" />
          <h2 id="cta-title" className="mx-auto max-w-2xl font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-5xl">
            Mira tu dinero moverse, por fin con calma
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/85">
            Crea tu cuenta gratis y apunta tu primer gasto con una foto del ticket.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 min-[400px]:flex-row">
            <Link
              href={routes.register}
              className="inline-flex h-14 items-center justify-center rounded-[18px] bg-white px-7 font-display text-base font-semibold text-brand-800 shadow-e3 transition-transform duration-300 ease-out-expo hover:-translate-y-0.5 active:scale-[0.97]"
            >
              Crear cuenta gratis
            </Link>
            <Link
              href={routes.login}
              className="inline-flex h-14 items-center justify-center rounded-[18px] px-7 font-display text-base font-semibold text-white ring-1 ring-white/40 transition-colors duration-300 hover:bg-white/10"
            >
              Ya tengo cuenta
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}


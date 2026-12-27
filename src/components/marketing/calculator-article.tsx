import type { ReactNode } from "react";
import type { Metadata } from "next";
import { ArrowUpRight, ChevronRight, LockKeyhole } from "lucide-react";
import { JsonLd } from "@/components/legal/json-ld";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { CONSULTED } from "./calculator-sources";
import { calculatorIndex, calculatorsFor, type CalculatorPage } from "./calculators";
import { guidesFor } from "./guides";
import { readMore } from "./public-pages";
import { ReferralLink } from "./referral-link";
import { breadcrumbJsonLd, calculatorJsonLd, faqJsonLd, organizationJsonLd } from "./structured-data";

const PROSE = "text-[17px] leading-relaxed text-fg-muted";
const H2 = "font-display text-2xl font-bold tracking-tight text-fg sm:text-[28px]";
const SIDE_LINK = "inline-flex min-h-11 items-center text-fg-muted hover:text-brand-fg";

/** Metadatos de una calculadora o del índice. */
export function calculatorMetadata({ title, description }: { title: string; description: string }, path: string, lang: Lang): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    ...socialMeta({ title, description, path, type: "article", lang }),
  };
}

/** Plantilla de una calculadora pública: primero la herramienta (`children`) y luego lo que hay que saber. */
export function CalculatorArticle({ page, lang, children }: { page: CalculatorPage; lang: Lang; children: ReactNode }) {
  const t = translator(lang);
  const index = calculatorIndex[lang];
  const others = calculatorsFor(lang).filter((other) => other !== page);
  const guide = guidesFor(lang).find((g) => g.path === page.guide);
  const related = [...(guide ? [guide] : []), ...readMore(page.path, lang)];
  const consulted = new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: "long", timeZone: "UTC" }).format(new Date(CONSULTED));
  const home = t("Inicio", "Home");
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:px-8">
      <JsonLd
        data={[
          ...calculatorJsonLd(page, lang),
          organizationJsonLd(lang),
          breadcrumbJsonLd([
            { name: home, path: routes.home },
            { name: index.label, path: routes.calculators.index },
            { name: page.label, path: page.path },
          ]),
          faqJsonLd(page.faq),
        ]}
      />
      <nav aria-label={t("Ruta de navegación", "Breadcrumb")} className="flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted">
        <ReferralLink href={routes.home} className="inline-flex min-h-11 items-center hover:text-brand-fg">
          {home}
        </ReferralLink>
        <ChevronRight aria-hidden className="size-4" />
        <ReferralLink href={routes.calculators.index} className="inline-flex min-h-11 items-center hover:text-brand-fg">
          {index.label}
        </ReferralLink>
        <ChevronRight aria-hidden className="size-4" />
        <span aria-current="page">{page.label}</span>
      </nav>
      <div className="mt-4 grid gap-14 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-16">
        <article className="max-w-3xl min-w-0">
          <h1 className="font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance text-fg sm:text-5xl">{page.heading}</h1>
          <p className="mt-5 text-lg leading-relaxed text-fg-muted sm:text-xl">{page.intro}</p>
          <p className="mt-4 mb-7 flex items-start gap-2 text-sm text-fg-muted">
            <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
            {t("Todo se calcula en tu navegador: lo que escribes no se envía ni se guarda.", "Everything is worked out in your browser: what you type isn't sent or saved.")}
          </p>

          {children}

          {page.sections.map((section) => (
            <section key={section.title} className="mt-12">
              <h2 className={H2}>{section.title}</h2>
              {section.paragraphs?.map((text) => (
                <p key={text} className={`${PROSE} mt-4`}>
                  {text}
                </p>
              ))}
              {section.steps && (
                <ol className={`${PROSE} mt-4 list-decimal space-y-2.5 pl-6 marker:font-semibold marker:text-brand-fg`}>
                  {section.steps.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ol>
              )}
              {section.list && (
                <ul className={`${PROSE} mt-4 list-disc space-y-2.5 pl-6 marker:text-brand-fg`}>
                  {section.list.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section className="mt-12">
            <h2 className={H2}>{t("Preguntas frecuentes", "Frequently asked questions")}</h2>
            <dl className="mt-4 divide-y divide-line">
              {page.faq.map((item) => (
                <div key={item.question} className="py-5">
                  <dt className="font-display text-[17px] font-semibold text-fg">{item.question}</dt>
                  <dd className={`${PROSE} mt-2`}>{item.answer}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mt-12 rounded-card border border-line bg-bg-subtle p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-fg">{t("De dónde sale", "Where this comes from")}</h2>
            <ul className="mt-2">
              {page.sources.map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 py-1.5 text-[15px] text-brand-fg underline-offset-4 hover:underline">
                    <span>{source.label}</span>
                    <ArrowUpRight aria-hidden className="size-4 shrink-0" />
                    <span className="sr-only">{t("(se abre en otra pestaña)", "(opens in a new tab)")}</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">
              {t("Consultado el", "Checked on")} <time dateTime={CONSULTED}>{consulted}</time>.{" "}
              {t(
                "El resultado es orientativo y no es asesoramiento financiero ni fiscal. Las normas cambian: si tienes dudas o hay mucho en juego, habla con un profesional.",
                "The result is a guide, not financial or tax advice. Rules change: if you're unsure or there's a lot at stake, talk to a professional.",
              )}
            </p>
          </section>
        </article>

        <nav aria-label={t("Más calculadoras", "More calculators")} className="lg:sticky lg:top-28 lg:self-start">
          <p className="font-display text-sm font-bold text-fg">{t("Más calculadoras", "More calculators")}</p>
          <ul className="mt-3">
            {others.map((other) => (
              <li key={other.path}>
                <ReferralLink href={other.path} className={SIDE_LINK}>
                  {other.label}
                </ReferralLink>
              </li>
            ))}
          </ul>
          {related.length > 0 && (
            <>
              <p className="mt-8 font-display text-sm font-bold text-fg">{t("Relacionado", "Related")}</p>
              <ul className="mt-3">
                {related.map((other) => (
                  <li key={other.path}>
                    <ReferralLink href={other.path} className={SIDE_LINK}>
                      {other.label}
                    </ReferralLink>
                  </li>
                ))}
              </ul>
            </>
          )}
        </nav>
      </div>
    </div>
  );
}

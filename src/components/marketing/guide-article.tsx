import { Fragment, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { buttonClasses } from "@/components/ui";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { calculatorsFor } from "./calculators";
import { guidesFor, type Guide } from "./guides";
import { readMore } from "./public-pages";
import { ReferralLink } from "./referral-link";

const PROSE = "text-[17px] leading-relaxed text-fg-muted";

/** El anuncio va entre dos bloques de lectura, lejos de los botones: evita clics por error. */
const UNIT_AFTER_SECTION = 1;

/** Plantilla de las páginas que explican una función de la app. `unit` es el bloque de anuncios, si toca. */
export function GuideArticle({ guide, lang, unit }: { guide: Guide; lang: Lang; unit?: ReactNode }) {
  const t = translator(lang);
  const others = guidesFor(lang).filter((other) => other !== guide);
  const calculators = calculatorsFor(lang).filter((page) => page.guide === guide.path);
  const more = readMore(guide.path, lang);
  const updated = new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: "long", timeZone: "UTC" }).format(new Date(guide.updated));
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:px-8">
      <nav aria-label={t("Ruta de navegación", "Breadcrumb")} className="flex items-center gap-1.5 text-sm text-fg-muted">
        <ReferralLink href={routes.home} className="inline-flex min-h-11 items-center hover:text-brand-fg">
          {t("Inicio", "Home")}
        </ReferralLink>
        <ChevronRight aria-hidden className="size-4" />
        <span aria-current="page">{guide.label}</span>
      </nav>
      <div className="mt-4 grid gap-14 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-20">
        <article className="max-w-3xl min-w-0">
          <h1 className="font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance text-fg sm:text-5xl">
            {guide.heading}
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-fg-muted sm:text-xl">{guide.intro}</p>
          <div className="mt-7 flex flex-col gap-3 min-[440px]:flex-row">
            <ReferralLink href={routes.register} className={buttonClasses({ size: "lg" })}>
              {t("Crear cuenta gratis", "Create a free account")}
            </ReferralLink>
            <ReferralLink href={routes.demo} className={buttonClasses({ size: "lg", variant: "ghost" })}>
              {t("Probar la demo", "Try the demo")}
            </ReferralLink>
          </div>
          <p className="mt-5 text-sm text-fg-muted">
            {t("Actualizado el", "Updated on")} <time dateTime={guide.updated}>{updated}</time>
          </p>

          {guide.sections.map((section, index) => (
            <Fragment key={section.title}>
              <section className="mt-12">
                <h2 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-[28px]">{section.title}</h2>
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
              {index === UNIT_AFTER_SECTION && unit}
            </Fragment>
          ))}

          <section className="mt-12">
            <h2 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-[28px]">{t("Preguntas frecuentes", "Frequently asked questions")}</h2>
            <dl className="mt-4 divide-y divide-line">
              {guide.faq.map((item) => (
                <div key={item.question} className="py-5">
                  <dt className="font-display text-[17px] font-semibold text-fg">{item.question}</dt>
                  <dd className={`${PROSE} mt-2`}>{item.answer}</dd>
                </div>
              ))}
            </dl>
          </section>
        </article>

        <nav aria-label={t("Más funciones", "More features")} className="lg:sticky lg:top-28 lg:self-start">
          <p className="font-display text-sm font-bold text-fg">{t("Más funciones", "More features")}</p>
          <ul className="mt-3">
            {others.map((other) => (
              <li key={other.path}>
                <ReferralLink href={other.path} className="inline-flex min-h-11 items-center text-fg-muted hover:text-brand-fg">
                  {other.label}
                </ReferralLink>
              </li>
            ))}
          </ul>
          {calculators.length > 0 && (
            <>
              <p className="mt-8 font-display text-sm font-bold text-fg">{t("Calculadoras sin registrarte", "Calculators, no sign-up")}</p>
              <ul className="mt-3">
                {calculators.map((page) => (
                  <li key={page.path}>
                    <ReferralLink href={page.path} className="inline-flex min-h-11 items-center text-fg-muted hover:text-brand-fg">
                      {page.label}
                    </ReferralLink>
                  </li>
                ))}
              </ul>
            </>
          )}
          {more.length > 0 && (
            <>
              <p className="mt-8 font-display text-sm font-bold text-fg">{t("Para saber más", "Read more")}</p>
              <ul className="mt-3">
                {more.map((page) => (
                  <li key={page.path}>
                    <ReferralLink href={page.path} className="inline-flex min-h-11 items-center text-fg-muted hover:text-brand-fg">
                      {page.label}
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

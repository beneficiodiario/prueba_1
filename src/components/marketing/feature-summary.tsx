import { ArrowRight, Check, ChevronRight, Info } from "lucide-react";
import { buttonClasses, Card, IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";
import { translator, type Lang } from "@/lib/i18n";
import { featureSlug } from "@/lib/public-features";
import { routes } from "@/lib/site";
import { TEXT_LINK } from "./article-page";
import { featureIcons } from "./feature-icons";
import { sectionIds } from "./content";
import { featureAt, type Feature } from "./features";
import { relatedPages } from "./public-pages";
import { ReferralAnchor, ReferralLink } from "./referral-link";

const H2 = "font-display text-2xl font-bold tracking-tight text-fg sm:text-[28px]";

/** Lo que ve quien abre una pantalla de la aplicación sin sesión: qué podría hacer en ella, con datos de ejemplo. */
export function FeatureSummary({ feature, lang }: { feature: Feature; lang: Lang }) {
  const t = translator(lang);
  const next = encodeURIComponent(feature.path);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:px-8">
      <nav aria-label={t("Ruta de navegación", "Breadcrumb")} className="flex items-center gap-1.5 text-sm text-fg-muted">
        <ReferralLink href={routes.home} className="inline-flex min-h-11 items-center hover:text-brand-fg">
          {t("Inicio", "Home")}
        </ReferralLink>
        <ChevronRight aria-hidden className="size-4" />
        <span aria-current="page">{feature.label}</span>
      </nav>

      <article>
        <div className="mt-4 grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="min-w-0">
            <IconTile icon={featureIcons[feature.path]} size="lg" />
            <h1 className="mt-5 font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance text-fg sm:text-5xl">{feature.heading}</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-fg-muted sm:text-xl">{feature.intro}</p>
            <div className="mt-7 flex flex-col gap-3 min-[440px]:flex-row min-[440px]:flex-wrap">
              <ReferralLink href={`${routes.register}?next=${next}`} className={buttonClasses({ size: "lg" })}>
                {t("Crear cuenta gratis", "Create a free account")}
              </ReferralLink>
              <ReferralLink href={`${routes.login}?next=${next}`} className={buttonClasses({ size: "lg", variant: "secondary" })}>
                {t("Ya tengo cuenta", "I already have an account")}
              </ReferralLink>
            </div>
            <DemoLink feature={feature} lang={lang} />
          </div>
          <Example feature={feature} lang={lang} />
        </div>

        <div className="mt-20 grid gap-14 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <section aria-labelledby="capacidades">
            <h2 id="capacidades" className={H2}>
              {t("Qué puedes hacer", "What you can do")}
            </h2>
            <ul className="mt-6 flex flex-col gap-4">
              {feature.can.map((text) => (
                <li key={text} className="flex gap-3 text-[17px] leading-relaxed text-fg">
                  <span className="mt-1 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-500/14 text-brand-fg">
                    <Check aria-hidden className="size-3" strokeWidth={3} />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
            <p className="mt-8 flex gap-3 rounded-card bg-surface-sunken p-5 text-[15px] leading-relaxed text-fg-muted">
              <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
              {feature.limit}
            </p>
            {feature.guide && (
              <ReferralLink href={feature.guide} className={cn(TEXT_LINK, "mt-4 inline-flex min-h-11 items-center")}>
                {t("Para saber más", "Read more")}: {relatedPages([feature.guide], lang)[0].label}
              </ReferralLink>
            )}
          </section>
          <Related feature={feature} lang={lang} />
        </div>
      </article>
    </div>
  );
}

/** La demo abre esa misma pantalla si la tiene; si no, por el inicio. */
function DemoLink({ feature, lang }: { feature: Feature; lang: Lang }) {
  const t = translator(lang);
  return (
    <ReferralLink
      href={feature.inDemo ? `${routes.demo}#/${featureSlug(feature.path)}` : routes.demo}
      className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand-fg underline-offset-4 hover:underline"
    >
      {feature.inDemo ? t("Verlo en la demo, sin cuenta", "See it in the demo, no account needed") : t("Probar la demo sin crear cuenta", "Try the demo without an account")}
      <ArrowRight aria-hidden className="size-4" />
    </ReferralLink>
  );
}

function Example({ feature, lang }: { feature: Feature; lang: Lang }) {
  const t = translator(lang);
  const { title, rows, total } = feature.example;
  return (
    <Card as="section" padding="none" radius="blob" aria-labelledby="ejemplo" className="w-full overflow-hidden shadow-e4">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <h2 id="ejemplo" className="font-display text-[17px] font-bold text-fg">
          {title}
        </h2>
        <span className="shrink-0 rounded-pill bg-surface-sunken px-2.5 py-1 text-xs font-semibold text-fg-muted">{t("Ejemplo", "Sample")}</span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={`${row.name}-${row.detail}`} className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
            <span className="min-w-0">
              <span className="block font-semibold text-fg">{row.name}</span>
              <span className="block text-sm text-fg-muted">{row.detail}</span>
            </span>
            {row.value && <span className="money shrink-0 text-right text-[15px] font-semibold text-fg">{row.value}</span>}
          </li>
        ))}
      </ul>
      {total && (
        <p className="flex items-center justify-between gap-4 border-t border-line bg-surface-sunken px-5 py-4 sm:px-6">
          <span className="font-semibold text-fg">{total.name}</span>
          <span className="money shrink-0 text-lg font-bold text-fg">{total.value}</span>
        </p>
      )}
    </Card>
  );
}

function Related({ feature, lang }: { feature: Feature; lang: Lang }) {
  const t = translator(lang);
  return (
    <nav aria-labelledby="relacionadas">
      <h2 id="relacionadas" className={H2}>
        {t("Se usa junto con", "Works together with")}
      </h2>
      <ul className="mt-6 flex flex-col gap-3">
        {feature.related.map((path) => (
          <li key={path}>
            <FeatureCard feature={featureAt(path, lang)} />
          </li>
        ))}
      </ul>
      <ReferralLink href={`${routes.home}#${sectionIds.allFeatures}`} className={cn(TEXT_LINK, "mt-4 inline-flex min-h-11 items-center")}>
        {t("Ver todas las funciones", "See all features")}
      </ReferralLink>
    </nav>
  );
}

/** Tarjeta que lleva a otra función: a su resumen, o a la pantalla de verdad si ya has entrado. */
export function FeatureCard({ feature }: { feature: Feature }) {
  return (
    <ReferralAnchor
      href={feature.path}
      className="flex h-full items-start gap-3.5 rounded-card border border-line bg-surface p-4 transition-colors duration-300 hover:border-brand-500"
    >
      <IconTile icon={featureIcons[feature.path]} size="sm" />
      <span className="min-w-0">
        <span className="block font-display text-[17px] font-semibold text-fg">{feature.label}</span>
        <span className="mt-0.5 block text-[15px] leading-relaxed text-fg-muted">{feature.summary}</span>
      </span>
    </ReferralAnchor>
  );
}

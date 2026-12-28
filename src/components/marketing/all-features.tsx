import { translator, type Lang } from "@/lib/i18n";
import { sectionIds } from "./content";
import { FeatureCard } from "./feature-summary";
import { featureAt, featureGroups } from "./features";

/** Todo lo que se puede hacer en la aplicación, por temas. Cada tarjeta lleva a su resumen, sin necesidad de cuenta. */
export function AllFeatures({ lang }: { lang: Lang }) {
  const t = translator(lang);
  return (
    <section aria-labelledby="todas-title" id={sectionIds.allFeatures} className="scroll-mt-24 border-t border-line py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 id="todas-title" className="max-w-2xl font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] text-fg sm:text-5xl">
          {t("Todo lo que puedes hacer", "Everything you can do")}
        </h2>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-fg-muted">
          {t("Abre cualquiera y mira qué hace, con un ejemplo. No hace falta cuenta.", "Open any of them to see what it does, with an example. No account needed.")}
        </p>
        <div className="mt-14 flex flex-col gap-12">
          {featureGroups.map((group) => (
            <section key={group.id} aria-labelledby={`grupo-${group.id}`}>
              <h3 id={`grupo-${group.id}`} className="font-display text-xl font-bold tracking-tight text-fg">
                {group.title[lang]}
              </h3>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.paths.map((path) => (
                  <li key={path}>
                    <FeatureCard feature={featureAt(path, lang)} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

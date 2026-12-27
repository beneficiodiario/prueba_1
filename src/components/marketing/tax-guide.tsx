import { Info } from "lucide-react";
import { translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { ArticlePage, TEXT_LINK } from "./article-page";
import { ReferralLink } from "./referral-link";
import { FinalCta } from "./sections";
import { taxGuideAt } from "./tax-guides";

/** Guía de un modelo informativo, con el aviso de que no es asesoramiento por delante del texto. */
export function TaxGuide({ path, lang }: { path: string; lang: Lang }) {
  const t = translator(lang);
  return (
    <>
      <ArticlePage
        page={taxGuideAt(path, lang)}
        lang={lang}
        notice={
          <div role="note" className="mt-6 flex items-start gap-3 rounded-card border border-line bg-bg-subtle p-4 text-[15px] leading-relaxed text-fg-muted sm:p-5">
            <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
            <div className="space-y-2">
              <p>
                {t(
                  "Esto es información general, no asesoramiento fiscal. Las normas cambian y cada caso es distinto: antes de presentar nada, compruébalo en la Agencia Tributaria o con un asesor.",
                  "This is general information, not tax advice. Rules change and every case is different: before you file anything, check it with the Spanish tax agency or an adviser.",
                )}
              </p>
              {path === routes.taxGuides.form721 && (
                <p>
                  <ReferralLink href={routes.calculators.form721} className={TEXT_LINK}>
                    {t("Comprueba si te toca con la calculadora", "Check whether you need to file with the calculator")}
                  </ReferralLink>
                </p>
              )}
            </div>
          </div>
        }
      />
      <FinalCta lang={lang} />
    </>
  );
}

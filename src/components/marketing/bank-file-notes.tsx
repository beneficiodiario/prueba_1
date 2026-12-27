import { RECOGNISED_BANKS } from "@/features/transactions/import/banks";
import { translator, type Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { TEXT_LINK } from "./article-page";
import { ReferralLink } from "./referral-link";

/** Los títulos que reconoce el importador para ese banco, sacados de su código, y lo que no se ha probado. */
export function BankFileNotes({ bank, lang }: { bank: string; lang: Lang }) {
  const t = translator(lang);
  const headers = RECOGNISED_BANKS.find(({ name }) => name === bank)?.headers ?? [];
  return (
    <section className="mt-12">
      <h2 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-[28px]">{t("Los títulos que reconocemos", "The titles we recognise")}</h2>
      <p className="mt-4 text-[17px] leading-relaxed text-fg-muted">
        {t(
          "Compara la fila de títulos de tu archivo. Si lleva estos, en este orden, sabrás que es el que esperamos.",
          "Compare them with the row of titles in your file. If it has these, in this order, it's the one we expect.",
        )}
      </p>
      {headers.map((titles, i) => (
        <ul
          key={titles.join("|")}
          translate="no"
          lang={titles.some((title) => /fecha|concepto|importe/i.test(title)) ? "es" : "en"}
          aria-label={headers.length > 1 ? t(`Archivo ${i + 1}`, `File ${i + 1}`) : t("Títulos del archivo", "File titles")}
          className="mt-4 flex flex-wrap gap-2 rounded-card border border-line bg-bg-subtle p-4"
        >
          {titles.map((title, position) => (
            <li key={`${title}-${position}`} className="rounded-lg border border-line bg-bg px-2.5 py-1 text-sm text-fg">
              {title}
            </li>
          ))}
        </ul>
      ))}
      <p className="mt-4 text-[17px] leading-relaxed text-fg-muted">
        {t(
          `Los hemos sacado de descargas documentadas por otras personas. No lo hemos probado con un extracto real de ${bank}, así que repasa la lista antes de confirmar. Si algo no cuadra, mira `,
          `We took them from downloads documented by other people. We haven't tested it with a real ${bank} statement, so go through the list before you confirm. If something doesn't look right, see `,
        )}
        <ReferralLink href={`${routes.banks}#si-no-se-lee`} className={TEXT_LINK}>
          {t("qué hacer si el archivo no se lee bien", "what to do if the file doesn't read well")}
        </ReferralLink>
        .
      </p>
      <p className="mt-4 text-sm leading-relaxed text-fg-muted">
        {t(
          `${site.name} no tiene relación ni acuerdo con ${bank}. Su nombre aparece aquí solo para que encuentres tu archivo.`,
          `${site.name} has no relationship or agreement with ${bank}. Its name is here only to help you find your file.`,
        )}
      </p>
    </section>
  );
}

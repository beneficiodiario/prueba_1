import type { Metadata } from "next";
import { ArticleIndex, articleMetadata } from "@/components/marketing/article-page";
import { bankEntries, bankIndex } from "@/components/marketing/banks";
import { FinalCta } from "@/components/marketing/sections";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return articleMetadata(bankIndex[lang], routes.banks, lang);
}

/** Índice de los bancos cuyo extracto reconoce el importador. */
export default async function BanksPage() {
  const { t, lang } = await getI18n();
  const entries = bankEntries(lang).map(({ name, page, note }) => ({
    name,
    path: page?.path ?? null,
    summary: page?.summary ?? note ?? t("Reconocemos su archivo de movimientos.", "We recognise its transactions file."),
  }));
  return (
    <>
      <ArticleIndex index={bankIndex[lang]} path={routes.banks} entries={entries} lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}

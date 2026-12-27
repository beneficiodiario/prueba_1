import type { Metadata } from "next";
import { ArticleIndex, articleMetadata } from "@/components/marketing/article-page";
import { comparisonIndex, comparisonsFor } from "@/components/marketing/comparisons";
import { FinalCta } from "@/components/marketing/sections";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

const PATH = routes.comparisons.index;

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return articleMetadata(comparisonIndex[lang], PATH, lang);
}

/** Índice de las comparativas. */
export default async function ComparisonsPage() {
  const { lang } = await getI18n();
  const entries = comparisonsFor(lang).map(({ label, path, summary }) => ({ name: label, path, summary }));
  return (
    <>
      <ArticleIndex index={comparisonIndex[lang]} path={PATH} entries={entries} lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}

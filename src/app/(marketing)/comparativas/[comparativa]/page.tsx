import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { comparisonIndex, findComparison } from "@/components/marketing/comparisons";
import { FinalCta } from "@/components/marketing/sections";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Una comparativa, en el idioma de quien entra. */
interface Props {
  params: Promise<{ comparativa: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await getI18n();
  const page = findComparison((await params).comparativa, lang);
  return page ? articleMetadata(page, page.path, lang) : {};
}

export default async function ComparisonPage({ params }: Props) {
  const { lang } = await getI18n();
  const page = findComparison((await params).comparativa, lang);
  if (!page) notFound();
  return (
    <>
      <ArticlePage page={page} lang={lang} parent={{ path: routes.comparisons.index, label: comparisonIndex[lang].label }} />
      <FinalCta lang={lang} />
    </>
  );
}

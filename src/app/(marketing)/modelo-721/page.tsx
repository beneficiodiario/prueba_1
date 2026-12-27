import type { Metadata } from "next";
import { articleMetadata } from "@/components/marketing/article-page";
import { TaxGuide } from "@/components/marketing/tax-guide";
import { taxGuideAt } from "@/components/marketing/tax-guides";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

const PATH = routes.taxGuides.form721;

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await getI18n();
  return articleMetadata(taxGuideAt(PATH, lang), PATH, lang);
}

export default async function Form721GuidePage() {
  const { lang } = await getI18n();
  return <TaxGuide path={PATH} lang={lang} />;
}

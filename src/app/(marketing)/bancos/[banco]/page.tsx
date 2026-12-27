import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage, articleMetadata } from "@/components/marketing/article-page";
import { BankFileNotes } from "@/components/marketing/bank-file-notes";
import { bankIndex, findBankArticle } from "@/components/marketing/banks";
import { FinalCta } from "@/components/marketing/sections";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Página de un banco compatible, en el idioma de quien entra. */
interface Props {
  params: Promise<{ banco: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await getI18n();
  const page = findBankArticle((await params).banco, lang);
  return page ? articleMetadata(page, page.path, lang) : {};
}

export default async function BankPage({ params }: Props) {
  const { lang } = await getI18n();
  const page = findBankArticle((await params).banco, lang);
  if (!page) notFound();
  return (
    <>
      <ArticlePage page={page} lang={lang} parent={{ path: routes.banks, label: bankIndex[lang].label }}>
        <BankFileNotes bank={page.bank} lang={lang} />
      </ArticlePage>
      <FinalCta lang={lang} />
    </>
  );
}

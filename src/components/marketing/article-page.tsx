import type { ReactNode } from "react";
import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { JsonLd } from "@/components/legal/json-ld";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { articleAuthors } from "./article-authors";
import type { Article, ArticleIndexText, ArticleSection, ComparisonTable } from "./article-types";
import { relatedPages, type PublicPage } from "./public-pages";
import { ReferralLink } from "./referral-link";
import { articleJsonLd, breadcrumbJsonLd, collectionJsonLd, faqJsonLd, organizationJsonLd } from "./structured-data";

const PROSE = "text-[17px] leading-relaxed text-fg-muted";
const H2 = "font-display text-2xl font-bold tracking-tight text-fg sm:text-[28px]";
const CRUMB = "inline-flex min-h-11 items-center hover:text-brand-fg";
export const TEXT_LINK = "font-medium text-brand-fg underline underline-offset-4 hover:no-underline";

/** Metadatos de una página informativa o de un índice. Los dos idiomas están en la misma dirección. */
export function articleMetadata({ title, description }: Pick<ArticleIndexText, "title" | "description">, path: string, lang: Lang): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path, languages: { es: path, en: path, "x-default": path } },
    ...socialMeta({ title, description, path, type: "article", lang }),
  };
}

/** Ruta de navegación: la misma que se declara en los datos estructurados. */
function Breadcrumb({ trail, lang }: { trail: readonly PublicPage[]; lang: Lang }) {
  const t = translator(lang);
  return (
    <nav aria-label={t("Ruta de navegación", "Breadcrumb")} className="flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted">
      {trail.map(({ path, label }, i) =>
        i === trail.length - 1 ? (
          <span key={path} aria-current="page">
            {label}
          </span>
        ) : (
          <span key={path} className="inline-flex items-center gap-1.5">
            <ReferralLink href={path} className={CRUMB}>
              {label}
            </ReferralLink>
            <ChevronRight aria-hidden className="size-4" />
          </span>
        ),
      )}
    </nav>
  );
}

const LongDate = ({ iso, lang }: { iso: string; lang: Lang }) => (
  <time dateTime={iso}>{new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso))}</time>
);

/** Quién firma y cuándo se revisó. */
function Byline({ updated, lang }: { updated: string; lang: Lang }) {
  const t = translator(lang);
  const names = articleAuthors.map((author) => author.name).join(t(" y ", " and "));
  return (
    <p className="mt-5 text-sm leading-relaxed text-fg-muted">
      {t(`Por ${names}, cofundadores de BeneficioDiario.`, `By ${names}, co-founders of BeneficioDiario.`)}{" "}
      {t("Actualizado el", "Updated on")} <LongDate iso={updated} lang={lang} />.
    </p>
  );
}

/** Dos opciones en columnas; el criterio va encima, a todo lo ancho, para que quepa en el móvil sin desplazar. */
function Comparison({ table, caption, lang }: { table: ComparisonTable; caption: string; lang: Lang }) {
  const t = translator(lang);
  return (
    <table className="mt-5 w-full table-fixed border-collapse text-left text-[15px] leading-relaxed">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {table.options.map((option) => (
            <th key={option} scope="col" className="border-b border-line-strong pr-4 pb-3 align-bottom font-display text-[17px] font-bold text-fg">
              {option}
            </th>
          ))}
        </tr>
      </thead>
      {table.rows.map(([criterion, first, second]) => (
        <tbody key={criterion} className="border-b border-line">
          <tr>
            <th colSpan={2} scope="rowgroup" className="pt-4 text-sm font-semibold text-fg">
              <span className="sr-only">{t("Criterio: ", "Point: ")}</span>
              {criterion}
            </th>
          </tr>
          <tr>
            <td className="pt-1 pr-4 pb-4 align-top text-fg-muted">{first}</td>
            <td className="pt-1 pr-4 pb-4 align-top text-fg-muted">{second}</td>
          </tr>
        </tbody>
      ))}
    </table>
  );
}

/** Los bloques de texto de una página, en el orden de siempre: párrafos, pasos, lista y tabla. */
export function ArticleSections({ sections, lang }: { sections: readonly ArticleSection[]; lang: Lang }) {
  return sections.map((section) => (
    <section key={section.title} id={section.id} className="mt-12 scroll-mt-28">
      <h2 className={H2}>{section.title}</h2>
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
      {section.table && <Comparison table={section.table} caption={section.title} lang={lang} />}
      {section.after?.map((text) => (
        <p key={text} className={`${PROSE} mt-4`}>
          {text}
        </p>
      ))}
    </section>
  ));
}

function Faq({ items, lang }: { items: Article["faq"]; lang: Lang }) {
  return (
    <section className="mt-12">
      <h2 className={H2}>{translator(lang)("Preguntas frecuentes", "Frequently asked questions")}</h2>
      <dl className="mt-4 divide-y divide-line">
        {items.map((item) => (
          <div key={item.question} className="py-5">
            <dt className="font-display text-[17px] font-semibold text-fg">{item.question}</dt>
            <dd className={`${PROSE} mt-2`}>{item.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Sources({ page, lang }: { page: Article; lang: Lang }) {
  const t = translator(lang);
  return (
    <section className="mt-12 rounded-card border border-line bg-bg-subtle p-5 sm:p-6">
      <h2 className="font-display text-lg font-bold text-fg">{t("De dónde sale", "Where this comes from")}</h2>
      <ul className="mt-2">
        {page.sources.map((source) => (
          <li key={source.url}>
            <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 py-1.5 text-[15px] text-brand-fg underline-offset-4 hover:underline">
              <span>{source.label}</span>
              <ArrowUpRight aria-hidden className="size-4 shrink-0" />
              <span className="sr-only">{t("(se abre en otra pestaña)", "(opens in a new tab)")}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm leading-relaxed text-fg-muted">
        {t("Consultado el", "Checked on")} <LongDate iso={page.updated} lang={lang} />.
      </p>
    </section>
  );
}

interface ArticlePageProps {
  page: Article;
  lang: Lang;
  /** Índice del que cuelga, si lo hay. */
  parent?: PublicPage;
  /** Aviso que hay que leer antes que el texto. */
  notice?: ReactNode;
  /** Bloques propios de la página, detrás de los del texto. */
  children?: ReactNode;
}

/** Plantilla de una página informativa: bancos, comparativas y guías de los modelos. */
export function ArticlePage({ page, lang, parent, notice, children }: ArticlePageProps) {
  const t = translator(lang);
  const trail = [{ path: routes.home, label: t("Inicio", "Home") }, ...(parent ? [parent] : []), page];
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:px-8">
      <JsonLd
        data={[
          articleJsonLd(page, lang),
          organizationJsonLd(lang),
          breadcrumbJsonLd(trail.map(({ path, label }) => ({ name: label, path }))),
          faqJsonLd(page.faq),
        ]}
      />
      <Breadcrumb trail={trail} lang={lang} />
      <div className="mt-4 grid gap-14 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-16">
        <article className="max-w-3xl min-w-0">
          <h1 className="font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance text-fg sm:text-5xl">{page.heading}</h1>
          <p className="mt-5 text-lg leading-relaxed text-fg-muted sm:text-xl">{page.intro}</p>
          <Byline updated={page.updated} lang={lang} />
          {notice}
          <ArticleSections sections={page.sections} lang={lang} />
          {children}
          <Faq items={page.faq} lang={lang} />
          {page.sources.length > 0 && <Sources page={page} lang={lang} />}
        </article>
        <nav aria-label={t("Relacionado", "Related")} className="lg:sticky lg:top-28 lg:self-start">
          <p className="font-display text-sm font-bold text-fg">{t("Relacionado", "Related")}</p>
          <ul className="mt-3">
            {relatedPages(parent ? [parent.path, ...page.related.filter((path) => path !== parent.path)] : page.related, lang).map((other) => (
              <li key={other.path}>
                <ReferralLink href={other.path} className="inline-flex min-h-11 items-center text-fg-muted hover:text-brand-fg">
                  {other.label}
                </ReferralLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}

export interface IndexEntry {
  name: string;
  summary: string;
  /** Página a la que lleva, si la tiene. */
  path: string | null;
}

/** Índice de páginas informativas: la lista primero y, si hace falta, lo que hay que saber. */
export function ArticleIndex({ index, path, entries, lang }: { index: ArticleIndexText; path: string; entries: readonly IndexEntry[]; lang: Lang }) {
  const t = translator(lang);
  const trail = [
    { path: routes.home, label: t("Inicio", "Home") },
    { path, label: index.label },
  ];
  const linked = entries.flatMap((entry) => (entry.path ? [{ path: entry.path, label: entry.name }] : []));
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:px-8">
      <JsonLd
        data={[
          collectionJsonLd({ ...index, path }, linked, lang),
          organizationJsonLd(lang),
          breadcrumbJsonLd(trail.map((crumb) => ({ name: crumb.label, path: crumb.path }))),
          ...(index.faq.length > 0 ? [faqJsonLd(index.faq)] : []),
        ]}
      />
      <Breadcrumb trail={trail} lang={lang} />
      <h1 className="mt-4 max-w-3xl font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.035em] text-balance text-fg sm:text-5xl">{index.heading}</h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-fg-muted sm:text-xl">{index.intro}</p>
      <Byline updated={index.updated} lang={lang} />
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {entries.map((entry) => {
          const text = (
            <span className="min-w-0">
              <span className="block font-display text-xl font-bold tracking-tight text-fg transition-colors duration-200 group-hover:text-brand-fg">{entry.name}</span>
              {entry.summary && <span className="mt-1 block max-w-3xl text-[17px] leading-relaxed text-fg-muted">{entry.summary}</span>}
            </span>
          );
          return (
            <li key={entry.name}>
              {entry.path ? (
                <ReferralLink href={entry.path} className="group flex items-center justify-between gap-6 rounded-field py-5">
                  {text}
                  <ArrowRight aria-hidden className="size-5 shrink-0 text-fg-subtle transition-transform duration-200 ease-out-quart group-hover:translate-x-1" />
                </ReferralLink>
              ) : (
                <div className="py-5">{text}</div>
              )}
            </li>
          );
        })}
      </ul>
      {index.sections.length > 0 && (
        <div className="max-w-3xl">
          <ArticleSections sections={index.sections} lang={lang} />
          <Faq items={index.faq} lang={lang} />
        </div>
      )}
    </div>
  );
}

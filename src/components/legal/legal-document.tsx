import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { breadcrumbJsonLd } from "@/components/marketing/structured-data";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { legal, routes } from "@/lib/site";
import { JsonLd } from "./json-ld";
import { legalLinks } from "./legal-links";

export interface LegalSection {
  id: string;
  title: string;
  content: ReactNode;
}

/** "2026-12-02" → "2 de diciembre de 2026". */
export function formatLegalDate(iso: string, lang: Lang = "es"): string {
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** Correo de contacto, el único canal para escribir a quien está detrás del servicio. */
export function LegalEmail() {
  return (
    <a href={`mailto:${legal.email}`} className="font-medium break-all text-brand-fg underline underline-offset-4">
      {legal.email}
    </a>
  );
}

/** Enlace a la web de quien está detrás del servicio. */
export function OwnerLink() {
  return (
    <a href={legal.ownerUrl} rel="noopener" className="font-medium text-brand-fg underline underline-offset-4">
      {legal.ownerName}
    </a>
  );
}

/** Enlace a la página de un tercero. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-fg underline underline-offset-4">
      {children}
    </a>
  );
}

/** Párrafo y listas con el estilo de los textos legales. */
export function P({ children }: { children: ReactNode }) {
  return <p className="mt-4 first:mt-0">{children}</p>;
}

export function UL({ children }: { children: ReactNode }) {
  return <ul className="mt-4 flex list-disc flex-col gap-2 pl-5 marker:text-brand-500">{children}</ul>;
}

export function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-7 font-display text-lg font-bold tracking-[-0.02em] text-fg">{children}</h3>;
}

/** Tabla con desplazamiento horizontal en móvil. */
export function Table({ caption, head, rows }: { caption: string; head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-card border border-line">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-sunken text-fg">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row, i) => (
            <tr key={i} className="align-top">
              {row.map((cell, j) => (
                <td key={j} className="px-4 py-3 text-fg-muted">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface LegalDocumentProps {
  lang: Lang;
  title: string;
  /** Ruta del documento, para las migas de pan. */
  path: string;
  intro: ReactNode;
  sections: readonly LegalSection[];
}

/** Documento legal con índice lateral, fecha de actualización y migas de pan estructuradas. */
export function LegalDocument({ lang, title, path, intro, sections }: LegalDocumentProps) {
  const t = translator(lang);
  return (
    <article className="mx-auto w-full max-w-6xl px-4 pt-8 pb-20 sm:px-6 sm:pt-12 lg:px-8">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: t("Inicio", "Home"), path: routes.home },
          { name: title, path },
        ])}
      />
      <nav aria-label={t("Migas de pan", "Breadcrumb")} className="text-sm text-fg-subtle">
        <ol className="flex items-center gap-1">
          <li>
            <Link href={routes.home} className="hover:text-fg">
              {t("Inicio", "Home")}
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page" className="text-fg-muted">
            {title}
          </li>
        </ol>
      </nav>

      <header className="mt-5 max-w-3xl">
        <h1 className="font-display text-4xl leading-[1.05] font-extrabold tracking-[-0.04em] text-fg sm:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-fg-subtle">
          {t("Última actualización:", "Last updated:")}{" "}
          <time dateTime={legal.lastUpdated}>{formatLegalDate(legal.lastUpdated, lang)}</time>
        </p>
        {lang === "en" && (
          <p role="note" className="mt-4 rounded-card border border-line bg-surface-2 p-4 text-sm leading-relaxed text-fg-muted">
            This is a courtesy translation. The original document is in Spanish and, if there is any discrepancy, the
            Spanish version prevails. You can read it by switching the language to ES at the top of the page.
          </p>
        )}
        <div className="mt-6 text-lg leading-relaxed text-fg-muted">{intro}</div>
      </header>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-14">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav aria-label={t("Índice del documento", "Table of contents")} className="rounded-card border border-line bg-surface-2 p-4 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
            <p className="font-display text-sm font-bold text-fg">{t("En esta página", "On this page")}</p>
            <ol className="mt-2 flex flex-col">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="flex min-h-10 items-baseline gap-2 rounded-xl px-2 py-1.5 text-sm text-fg-muted transition-colors hover:bg-surface-sunken hover:text-fg"
                  >
                    <span className="tabular w-5 shrink-0 text-fg-subtle">{i + 1}.</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <div className="max-w-3xl text-base leading-[1.75] text-fg-muted [&_a]:break-words [&_strong]:font-semibold [&_strong]:text-fg">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-t`} className="scroll-mt-24 border-t border-line pt-8 pb-4 first:border-t-0 first:pt-0">
              <h2 id={`${s.id}-t`} className="font-display text-2xl font-bold tracking-[-0.025em] text-fg">
                {i + 1}. {s.title}
              </h2>
              <div className="mt-4 [&_a]:font-medium [&_a]:text-brand-fg [&_a]:underline [&_a]:decoration-brand-500/40 [&_a]:underline-offset-4 [&_a:hover]:decoration-brand-500">
                {s.content}
              </div>
            </section>
          ))}

          <nav aria-label={t("Otros documentos legales", "Other legal documents")} className="mt-12 rounded-card border border-line bg-surface-2 p-5">
            <p className="font-display text-sm font-bold text-fg">{t("Otros documentos", "Other documents")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {legalLinks
                .filter((l) => l.href !== path)
                .map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      className="inline-flex min-h-11 items-center rounded-pill border border-line bg-surface px-4 text-sm font-medium text-fg transition-colors hover:border-line-strong"
                    >
                      {l.label[lang]}
                    </Link>
                  </li>
                ))}
            </ul>
          </nav>
        </div>
      </div>
    </article>
  );
}

import { Link } from 'react-router-dom'
import { useSeo } from '../lib/seo'
import { documentJsonLd } from '../lib/structuredData'
import { DOCUMENT_PAGES, documentTitle } from '../data/routes'
import { LEGAL_LINKS } from '../data/legalPages'
import { AUTHORS, AUTHORS_PATH } from '../data/authors'
import { SITE } from '../data/seo'
import { useConsent } from '../lib/ConsentContext'
import PageHeader from '../components/PageHeader'
import Footer from '../components/Footer'

const T = {
  es: {
    skip: 'Saltar al contenido principal', breadcrumb: 'Ruta de navegación', home: 'Inicio', homePath: '/',
    kinds: { legal: 'Información legal', guide: 'Aprende con criterio' }, site: 'El portal',
    by: 'Por', and: 'y', team: 'Equipo editorial Beneficio Diario', updated: 'Actualizado el', locale: 'es-ES',
    toc: 'En esta página', tocLabel: 'Índice de esta página', more: 'Sigue leyendo', moreLabel: 'Contenido relacionado',
    other: 'Read this guide in English',
    risk: <>Información general, sin rentabilidad garantizada. Consulta el <Link to="/aviso-de-riesgos" className="underline text-brand-fg">aviso de riesgos</Link> y la <Link to="/transparencia" className="underline text-brand-fg">política de afiliación</Link> antes de utilizar un tercero.</>,
  },
  en: {
    skip: 'Skip to main content', breadcrumb: 'Breadcrumb', home: 'Home', homePath: '/en',
    kinds: { guide: 'Learn before you choose' }, site: 'The portal',
    by: 'By', and: 'and', team: 'Beneficio Diario editorial team', updated: 'Updated on', locale: 'en-GB',
    toc: 'On this page', tocLabel: 'Table of contents', more: 'Keep reading', moreLabel: 'Related content',
    other: 'Leer esta guía en español',
    risk: <>General information with no guaranteed returns. Read the <Link to="/aviso-de-riesgos" hrefLang="es" className="underline text-brand-fg">risk notice (ES)</Link> and the <Link to="/transparencia" hrefLang="es" className="underline text-brand-fg">affiliate policy (ES)</Link> before using a third party.</>,
  },
}

const TEXT = 'font-serif text-[17px] leading-[1.8] text-fg-muted'
const sectionId = (section, index) => section.id || `seccion-${index + 1}`

/** Los autores, enlazados a su ficha. */
function Byline({ t }) {
  return <>{t.by} {AUTHORS.map((author, index) => <span key={author.id}>
    {index > 0 && ` ${t.and} `}<Link to={`${AUTHORS_PATH}#${author.id}`} rel="author" className="text-fg underline underline-offset-4 hover:text-brand-fg">{author.name}</Link>
  </span>)}</>
}

/** Tabla con su propio desplazamiento: en el móvil no ensancha la página. */
function DataTable({ table, label }) {
  return <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-xl border border-line my-5">
    <table className="w-full min-w-[30rem] text-left font-body text-sm">
      <thead className="bg-surface-2 text-fg"><tr>{table.head.map(cell => <th key={cell} scope="col" className="px-4 py-3 font-semibold">{cell}</th>)}</tr></thead>
      <tbody>{table.rows.map(row => <tr key={row[0]} className="border-t border-line align-top">
        {row.map((cell, index) => index === 0
          ? <th key={index} scope="row" className="px-4 py-3 font-semibold text-fg">{cell}</th>
          : <td key={index} className="px-4 py-3 text-fg-muted">{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>
}

export default function DocumentPage({ page }) {
  const { openPreferences } = useConsent()
  const lang = page.lang || 'es'
  const t = T[lang]
  const isGuide = page.kind === 'guide'
  useSeo({ ...page, title: documentTitle(page.title), lang, type: isGuide ? 'article' : 'website', image: SITE.logo, jsonLd: documentJsonLd(page) })
  const related = (page.kind === 'legal' ? LEGAL_LINKS.map(link => link.path) : page.related || [])
    .filter(path => path !== page.path).map(path => DOCUMENT_PAGES.find(item => item.path === path)).filter(Boolean)
  const otherLang = lang === 'en' ? 'es' : 'en'
  return <div className="min-h-screen bg-bg text-fg">
    <a href="#contenido" className="skip-link">{t.skip}</a>
    <PageHeader lang={lang} />
    <main id="contenido" className="container-page max-w-content py-12 sm:py-20">
      <nav aria-label={t.breadcrumb} className="font-body text-xs text-fg-muted mb-8 flex gap-2 flex-wrap">
        <Link to={t.homePath} className="hover:text-brand-fg">{t.home}</Link><span aria-hidden="true">/</span><span aria-current="page">{page.label}</span>
      </nav>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_16rem] gap-12 lg:gap-20 items-start">
        <article className="min-w-0 max-w-[48rem]">
          <p className="font-body text-eyebrow uppercase text-brand-fg mb-4">{t.kinds[page.kind] || t.site}</p>
          <h1 className="font-display text-display-2 text-balance mb-5">{page.title}</h1>
          <p className="font-body text-xs text-fg-muted mb-8">{isGuide ? <Byline t={t} /> : t.team} · {t.updated} <time dateTime={page.updated}>{new Intl.DateTimeFormat(t.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' }).format(new Date(`${page.updated}T12:00:00Z`))}</time>
            {page.alternates && <> · <Link to={page.alternates[otherLang]} lang={otherLang} hrefLang={otherLang} className="text-brand-fg underline underline-offset-4">{t.other}</Link></>}
          </p>
          {page.intro && <p className="font-body text-lead text-fg-muted mb-10 leading-relaxed">{page.intro}</p>}
          {page.path === '/cookies' && <button type="button" onClick={openPreferences} className="mb-10 rounded-xl border border-brand-500/40 bg-brand-500/10 px-5 py-3 font-display font-bold text-brand-fg">Configurar privacidad</button>}
          <div className="space-y-10">
            {page.sections.map((section, index) => <section key={sectionId(section, index)} id={sectionId(section, index)} className="scroll-mt-28">
              <h2 className="font-display font-bold text-xl mb-4">{section.h}</h2>
              {section.p?.map(paragraph => <p key={paragraph} className={`${TEXT} mb-4`}>{paragraph}</p>)}
              {section.list && <ul className={`${TEXT} list-disc pl-6 space-y-2 mb-4 marker:text-brand-fg`}>{section.list.map(item => <li key={item}>{item}</li>)}</ul>}
              {section.table && <DataTable table={section.table} label={section.h} />}
              {section.after?.map(paragraph => <p key={paragraph} className={`${TEXT} mb-4`}>{paragraph}</p>)}
              {section.links && <ul className="space-y-3 font-body text-sm mt-5">{section.links.map(link => <li key={link.href}>
                <a href={link.href} rel={link.href.startsWith('http') ? 'noopener noreferrer' : undefined} className="text-brand-fg underline underline-offset-4 break-words">{link.label}</a>
              </li>)}</ul>}
            </section>)}
          </div>
          {isGuide && <aside className="mt-12 rounded-card border border-warning/25 bg-warning/[0.06] p-5 font-body text-sm text-fg-muted leading-relaxed">{t.risk}</aside>}
        </article>
        <aside className="lg:sticky lg:top-28 border-t lg:border-t-0 lg:border-l border-line pt-7 lg:pt-0 lg:pl-7">
          <nav aria-label={t.tocLabel}><p className="font-display font-bold text-sm mb-4">{t.toc}</p>
            <ul className="space-y-3 font-body text-sm text-fg-muted">{page.sections.map((section, index) => <li key={index}><a href={`#${sectionId(section, index)}`} className="hover:text-brand-fg">{section.h}</a></li>)}</ul>
          </nav>
          <nav aria-label={t.moreLabel} className="mt-9 pt-6 border-t border-line"><p className="font-display font-bold text-sm mb-4">{t.more}</p>
            <ul className="space-y-3 font-body text-sm text-brand-fg">{related.map(item => <li key={item.path}><Link to={item.path} className="hover:underline">{item.label}</Link></li>)}</ul>
          </nav>
        </aside>
      </div>
    </main>
    <Footer lang={lang} />
  </div>
}

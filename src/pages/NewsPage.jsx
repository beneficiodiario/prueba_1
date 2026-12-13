import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { useSeo } from '../lib/seo'
import { SITE } from '../data/seo'
import { absoluteUrl } from '../lib/structuredData'
import { Section, SectionHeader } from '../components/ui/Section'
import { Card, Badge } from '../components/ui/Card'
import PageHeader from '../components/PageHeader'
import Footer from '../components/Footer'
import { FiRadio, FiClock, FiExternalLink, FiArrowUpRight } from '../components/ui/icons'
import { fadeUp, stagger, viewport, revealInitial } from '../lib/motion'
import newsData from '../data/news.json'

// ════════════════════════════════════════════════════════════════
//  /noticias — listado completo de noticias cripto + bolsa.
//  Los datos los actualiza un GitHub Action diario (ver
//  scripts/update-news.mjs). Esta página es la "cebolla" SEO: cada
//  noticia tiene su propio NewsArticle en el JSON-LD ItemList.
// ════════════════════════════════════════════════════════════════

const T = {
  es: {
    pageTitle: 'Noticias cripto y bolsa · BeneficioDiario',
    pageDesc: 'Las noticias más destacadas del día de criptomonedas, bolsa y mercados financieros, seleccionadas por BeneficioDiario. Actualizadas automáticamente cada día.',
    eyebrow: 'Noticias del día',
    title: 'Lo que mueve hoy a cripto y a bolsa',
    sub: 'Resumen diario de las noticias más relevantes de criptomonedas, mercados tradicionales y los proyectos que seguimos. Actualizado automáticamente.',
    filters: { all: 'Todas', crypto: 'Cripto', stocks: 'Bolsa', ai: 'IA', world: 'Mundo' },
    read: 'Leer en',
    moreOnBlog: 'Ver análisis en el blog →',
    updated: 'Actualizado',
    none: 'No hay noticias publicadas por ahora. Vuelve mañana por la mañana — se actualiza cada día.',
    disclaimer: 'Resúmenes editoriales con enlace a la fuente original. No es asesoramiento financiero: contrasta antes de operar.',
  },
  en: {
    pageTitle: 'Crypto and stocks news · BeneficioDiario',
    pageDesc: 'The top crypto, stocks and financial market stories of the day, curated by BeneficioDiario. Updated automatically every day.',
    eyebrow: 'Daily news',
    title: 'What moves crypto and stocks today',
    sub: 'Daily summary of the most relevant stories from crypto, traditional markets and the projects we follow. Updated automatically.',
    filters: { all: 'All', crypto: 'Crypto', stocks: 'Stocks', ai: 'AI', world: 'World' },
    read: 'Read on',
    moreOnBlog: 'See analysis on the blog →',
    updated: 'Updated',
    none: 'No news published yet. Check back tomorrow morning — updated every day.',
    disclaimer: 'Editorial summaries with a link to the original source. Not financial advice: verify before trading.',
  },
}

function formatDate(iso, lang) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

function timeAgo(iso, lang) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const minutes = Math.round((Date.now() - d.getTime()) / 60000)
  if (minutes < 60) return lang === 'en' ? `${minutes}m ago` : `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return lang === 'en' ? `${hours}h ago` : `hace ${hours} h`
  const days = Math.round(hours / 24)
  if (days < 7) return lang === 'en' ? `${days}d ago` : `hace ${days} días`
  return formatDate(iso, lang)
}

function newsListJsonLd({ lang, items, url }) {
  const siteUrl = SITE.url
  const path = url || (lang === 'en' ? '/en/news' : '/noticias')
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': absoluteUrl(path),
        name: T[lang].pageTitle,
        description: T[lang].pageDesc,
        inLanguage: lang,
        url: absoluteUrl(path),
        isAccessibleForFree: true,
        publisher: { '@type': 'Organization', name: SITE.name, url: siteUrl, logo: absoluteUrl(SITE.logo) },
      },
      {
        '@type': 'ItemList',
        itemListElement: items.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'NewsArticle',
            headline: item.title?.[lang] || item.title?.es,
            description: item.summary?.[lang] || item.summary?.es,
            datePublished: item.publishedAt,
            dateModified: item.publishedAt,
            inLanguage: lang,
            isAccessibleForFree: true,
            author: {
              '@type': 'Organization',
              name: item.source?.name || SITE.name,
              url: item.source?.url || siteUrl,
            },
            publisher: { '@type': 'Organization', name: SITE.name, url: siteUrl },
            mainEntityOfPage: item.source?.url || absoluteUrl(path),
          },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: lang === 'en' ? 'Home' : 'Inicio', item: absoluteUrl(lang === 'en' ? '/en' : '/') },
          { '@type': 'ListItem', position: 2, name: T[lang].eyebrow, item: absoluteUrl(path) },
        ],
      },
    ],
  }
}

export default function NewsPage({ lang = 'es' }) {
  const t = T[lang] || T.es
  const path = lang === 'en' ? '/en/news' : '/noticias'
  const items = useMemo(() => newsData?.items || [], [])
  const [filter, setFilter] = useState('all')

  const filtered = useMemo(() => {
    if (filter === 'all') return items
    return items.filter(n => n.category === filter)
  }, [items, filter])

  useSeo({
    title: t.pageTitle,
    description: t.pageDesc,
    path,
    lang,
    image: SITE.logo,
    alternates: { es: '/noticias', en: '/en/news' },
    jsonLd: newsListJsonLd({ lang, items, url: path }),
  })

  return (
    <div className="min-h-screen bg-bg text-fg transition-colors duration-slow">
      <a href="#contenido" className="skip-link">
        {lang === 'en' ? 'Skip to main content' : 'Saltar al contenido principal'}
      </a>

      <PageHeader lang={lang} />

      <main id="contenido">
        <Section tone="base" width="content">
          <SectionHeader
            eyebrow={t.eyebrow}
            eyebrowIcon={FiRadio}
            title={t.title}
            subtitle={t.sub}
            size="display-2"
          />

          {/* Filtros */}
          <div className="flex flex-wrap justify-center gap-2 mb-10">
            {Object.entries(t.filters).map(([key, label]) => {
              const isActive = filter === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-pill px-4 py-2 font-display font-bold text-xs uppercase tracking-[0.1em] transition-all ${
                    isActive
                      ? 'bg-brand-500 text-white shadow-e1'
                      : 'bg-surface-2 text-fg-muted border border-line hover:border-brand-500/40'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>

          {/* Fecha de actualización */}
          <p className="text-center font-body text-xs text-fg-subtle mb-8">
            {t.updated} · {formatDate(newsData?.updatedAt, lang)}
          </p>

          {/* Grid de noticias */}
          {filtered.length ? (
            <motion.div
              variants={stagger(0.06)}
              initial={revealInitial}
              whileInView="visible"
              viewport={viewport}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {filtered.map((item) => {
                const title = item.title?.[lang] || item.title?.es
                const summary = item.summary?.[lang] || item.summary?.es
                const url = item.source?.url
                const tone = item.category === 'crypto'
                  ? 'warning'
                  : item.category === 'stocks'
                    ? 'brand'
                    : item.category === 'ai'
                      ? 'neutral'
                      : item.category === 'world'
                        ? 'danger'
                        : 'neutral'
                const catLabel = item.category === 'crypto'
                  ? (lang === 'en' ? 'Crypto' : 'Cripto')
                  : item.category === 'stocks'
                    ? (lang === 'en' ? 'Stocks' : 'Bolsa')
                    : item.category === 'ai'
                      ? (lang === 'en' ? 'AI' : 'IA')
                      : item.category === 'world'
                        ? (lang === 'en' ? 'World' : 'Mundo')
                        : (lang === 'en' ? 'Markets' : 'Mercados')

                return (
                  <motion.article key={item.id} variants={fadeUp}>
                    <Card interactive className="h-full flex flex-col">
                      <div className="p-6 flex-1 flex flex-col">
                        <div className="flex items-center gap-2 mb-3">
                          <Badge tone={tone}>{catLabel}</Badge>
                          {item.importance === 'high' && (
                            <Badge tone="danger" className="!bg-danger/10">
                              {lang === 'en' ? 'Hot' : 'Caliente'}
                            </Badge>
                          )}
                        </div>

                        <h3 className="font-display font-bold text-lg sm:text-xl text-fg mb-3 text-balance">
                          {title}
                        </h3>

                        <p className="font-body text-sm text-fg-muted mb-5 flex-1 line-clamp-3">
                          {summary}
                        </p>

                        <div className="flex items-center justify-between gap-3 mt-auto pt-4 border-t border-line">
                          <span className="inline-flex items-center gap-1.5 font-body text-[11px] text-fg-subtle">
                            <FiClock size={11} aria-hidden="true" />
                            {timeAgo(item.publishedAt, lang)}
                          </span>

                          {url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 font-display font-bold text-xs text-brand-fg hover:text-brand-700 transition-colors"
                            >
                              {t.read} {item.source?.name}
                              <FiExternalLink size={12} aria-hidden="true" />
                            </a>
                          ) : item.source?.name && (
                            <span className="font-body text-[11px] text-fg-subtle">
                              {item.source.name}
                            </span>
                          )}
                        </div>
                      </div>
                    </Card>
                  </motion.article>
                )
              })}
            </motion.div>
          ) : (
            <p className="text-center font-body text-base text-fg-muted py-16">{t.none}</p>
          )}

          <p className="mt-12 text-center font-body text-xs text-fg-subtle max-w-[64ch] mx-auto">
            {t.disclaimer}
          </p>
        </Section>
      </main>

      <Footer lang={lang} />
    </div>
  )
}

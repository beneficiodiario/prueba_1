import { SITE, PAGES, faqs } from './seo.js'
import { LEGAL_PAGES } from './legalPages.js'
import { INFORMATION_PAGES } from './informationPages.js'
import { BILINGUAL_GUIDE_PAGES } from './guides/index.js'
import { blogPosts } from './content.js'
import { articleDate, articleJsonLd, documentJsonLd, homeJsonLd, newsJsonLd } from '../lib/structuredData.js'
import news from './news.json' with { type: 'json' }

export const DOCUMENT_PAGES = [...INFORMATION_PAGES, ...BILINGUAL_GUIDE_PAGES, ...LEGAL_PAGES]
/** Guías que se enseñan en cada idioma: en inglés solo están traducidas las nuevas. */
export const guidesFor = lang => DOCUMENT_PAGES.filter(page => page.kind === 'guide' && (page.lang || 'es') === lang)
export const documentTitle = title => title.includes(SITE.name) || title.length > 45 ? title : `${title} · ${SITE.name}`
export const articleTitle = title => title.length > 45 ? title : `${title} · ${SITE.name}`
export const articlePath = (post, lang) => `${lang === 'en' ? '/en' : ''}/blog/${post.slug}`
export const articleMeta = (post, lang) => ({
  title: articleTitle(post.seoTitle?.[lang] || post.title[lang]), description: post.excerpt[lang],
  path: articlePath(post, lang), image: post.extraImage || post.image, type: 'article', lang,
  alternates: { es: articlePath(post, 'es'), en: articlePath(post, 'en') },
  jsonLd: articleJsonLd({ title: post.title[lang], description: post.excerpt[lang],
    image: post.extraImage || post.image, date: articleDate(post), url: articlePath(post, lang), lang }),
})

const NEWS_META = {
  es: {
    title: 'Noticias cripto y bolsa del día · BeneficioDiario',
    description: 'Las noticias más destacadas del día de criptomonedas, bolsa y mercados financieros, seleccionadas por BeneficioDiario y actualizadas automáticamente cada día.',
    path: '/noticias', label: 'Noticias del día',
  },
  en: {
    title: 'Daily crypto and stocks news · BeneficioDiario',
    description: 'The top crypto, stocks and financial market stories of the day, curated by BeneficioDiario and updated automatically every day.',
    path: '/en/news', label: 'Daily news',
  },
}

export const newsMeta = lang => {
  const { label, ...meta } = NEWS_META[lang]
  return { ...meta, lang, alternates: { es: '/noticias', en: '/en/news' }, image: SITE.logo,
    jsonLd: newsJsonLd({ ...meta, label, items: news.items || [], url: meta.path, lang }) }
}

export const INDEXABLE_ROUTES = [
  ...['es', 'en'].map(lang => ({ ...PAGES.home[lang], lang,
    alternates: { es: '/', en: '/en' }, image: SITE.logo,
    jsonLd: homeJsonLd({ lang, faqs, url: PAGES.home[lang].path }),
  })),
  ...['es', 'en'].map(lang => ({ ...PAGES.velora[lang], lang,
    alternates: { es: PAGES.velora.es.path, en: PAGES.velora.en.path }, image: SITE.logo,
    jsonLd: documentJsonLd({ ...PAGES.velora[lang], label: 'Velora', lang }),
  })),
  ...['es', 'en'].map(newsMeta),
  ...blogPosts.flatMap(post => ['es', 'en'].filter(lang => post.content?.[lang]).map(lang => ({
    ...articleMeta(post, lang), lastmod: post.modifiedAt || articleDate(post),
  }))),
  ...DOCUMENT_PAGES.map(page => ({ ...page, title: documentTitle(page.title),
    lang: page.lang || 'es', lastmod: page.updated, image: SITE.logo, type: page.kind === 'guide' ? 'article' : 'website', jsonLd: documentJsonLd(page) })),
]

export const NOT_FOUND_META = {
  title: 'Página no encontrada (404) · Beneficio Diario',
  description: 'Esta página no existe. Vuelve a Beneficio Diario o explora nuestras guías gratuitas sobre criptomonedas, airdrops e ingresos pasivos.',
  path: '/404', lang: 'es', noindex: true, canonical: false, jsonLd: null,
}

import { SITE, PAGES, faqs } from './seo.js'
import { LEGAL_PAGES } from './legalPages.js'
import { INFORMATION_PAGES } from './informationPages.js'
import { blogPosts } from './content.js'
import { articleDate, articleJsonLd, documentJsonLd, homeJsonLd } from '../lib/structuredData.js'

export const DOCUMENT_PAGES = [...INFORMATION_PAGES, ...LEGAL_PAGES]
export const documentTitle = title => title.includes(SITE.name) ? title : `${title} · ${SITE.name}`
export const articleTitle = title => title.length > 45 ? title : `${title} · ${SITE.name}`
export const articlePath = (post, lang) => `${lang === 'en' ? '/en' : ''}/blog/${post.slug}`
export const articleMeta = (post, lang) => ({
  title: articleTitle(post.title[lang]), description: post.excerpt[lang],
  path: articlePath(post, lang), image: post.extraImage || post.image, type: 'article', lang,
  alternates: { es: articlePath(post, 'es'), en: articlePath(post, 'en') },
  jsonLd: articleJsonLd({ title: post.title[lang], description: post.excerpt[lang],
    image: post.extraImage || post.image, date: articleDate(post), url: articlePath(post, lang), lang }),
})

const APP_WAITLIST_META = {
  es: {
    title: 'App BeneficioDiario · Controla tus finanzas en una sola pantalla',
    description: 'Lista de espera para la app móvil de BeneficioDiario. Banco, broker, cripto y efectivo en un mismo sitio. Los 500 primeros tienen 1 año gratis.',
    path: '/app',
  },
  en: {
    title: 'BeneficioDiario App · All your finances in one place',
    description: 'Waitlist for the BeneficioDiario mobile app. Bank, broker, crypto and cash in a single app. First 500 users get 1 year free.',
    path: '/en/app',
  },
}

const NEWS_META = {
  es: {
    title: 'Noticias cripto y bolsa del día · BeneficioDiario',
    description: 'Las noticias más destacadas del día de criptomonedas, bolsa y mercados financieros, seleccionadas por BeneficioDiario y actualizadas automáticamente cada día.',
    path: '/noticias',
  },
  en: {
    title: 'Daily crypto and stocks news · BeneficioDiario',
    description: 'The top crypto, stocks and financial market stories of the day, curated by BeneficioDiario and updated automatically every day.',
    path: '/en/news',
  },
}

export const INDEXABLE_ROUTES = [
  ...['es', 'en'].map(lang => ({ ...PAGES.home[lang], lang,
    alternates: { es: '/', en: '/en' }, image: SITE.logo,
    jsonLd: homeJsonLd({ lang, faqs, url: PAGES.home[lang].path }),
  })),
  ...['es', 'en'].map(lang => ({ ...APP_WAITLIST_META[lang], lang,
    alternates: { es: '/app', en: '/en/app' }, image: SITE.logo, jsonLd: null,
  })),
  ...['es', 'en'].map(lang => ({ ...NEWS_META[lang], lang,
    alternates: { es: '/noticias', en: '/en/news' }, image: SITE.logo, jsonLd: null,
  })),
  ...blogPosts.flatMap(post => ['es', 'en'].filter(lang => post.content?.[lang]).map(lang => ({
    ...articleMeta(post, lang), lastmod: post.modifiedAt || articleDate(post),
  }))),
  ...DOCUMENT_PAGES.map(page => ({ ...page, title: documentTitle(page.title),
    lang: 'es', lastmod: page.updated, jsonLd: documentJsonLd(page) })),
]

export const NOT_FOUND_META = {
  title: 'Página no encontrada (404) · Beneficio Diario',
  description: 'Esta página no existe. Vuelve a Beneficio Diario o explora nuestras guías gratuitas sobre criptomonedas, airdrops e ingresos pasivos.',
  path: '/404', lang: 'es', noindex: true, canonical: false, jsonLd: null,
}

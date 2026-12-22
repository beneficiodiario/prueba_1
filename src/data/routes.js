import { SITE, PAGES, faqs } from './seo.js'
import { LEGAL_PAGES } from './legalPages.js'
import { INFORMATION_PAGES } from './informationPages.js'
import { BILINGUAL_GUIDE_PAGES } from './guides/index.js'
import { blogPosts, projects } from './content.js'
import { articleDate, articleJsonLd, documentJsonLd, homeJsonLd } from '../lib/structuredData.js'

export const DOCUMENT_PAGES = [...INFORMATION_PAGES, ...BILINGUAL_GUIDE_PAGES, ...LEGAL_PAGES]
/** Guías que se enseñan en cada idioma: en inglés solo están traducidas las nuevas. */
export const guidesFor = lang => DOCUMENT_PAGES.filter(page => page.kind === 'guide' && (page.lang || 'es') === lang)
export const documentTitle = title => title.includes(SITE.name) || title.length > 45 ? title : `${title} · ${SITE.name}`
export const articleTitle = title => title.length > 45 ? title : `${title} · ${SITE.name}`
export const articlePath = (post, lang) => `${lang === 'en' ? '/en' : ''}/blog/${post.slug}`
export const articleMeta = (post, lang) => ({
  title: articleTitle(post.seoTitle?.[lang] || post.title[lang]), description: post.excerpt[lang],
  path: articlePath(post, lang), image: post.image, imageAlt: post.imageAlt[lang], type: 'article', lang,
  published: articleDate(post), modified: post.modifiedAt, section: post.tag[lang],
  alternates: { es: articlePath(post, 'es'), en: articlePath(post, 'en') },
  jsonLd: articleJsonLd({ title: post.title[lang], description: post.excerpt[lang],
    image: post.image, date: articleDate(post), modified: post.modifiedAt, section: post.tag[lang], url: articlePath(post, lang), lang }),
})

/** Los usan el prerender y la SPA, para que digan lo mismo. */
export const homeMeta = lang => ({
  ...PAGES.home[lang], lang, alternates: { es: '/', en: '/en' }, image: SITE.ogImage,
  imageAlt: lang === 'en' ? 'TxFlow and RISEx logos' : 'Logos de TxFlow y RISEx',
  jsonLd: homeJsonLd({ lang, faqs, url: PAGES.home[lang].path,
    projects: projects.filter(project => project.featured && project.airdrop?.status !== 'closed') }),
})

const NEWS_META = {
  es: {
    title: 'Titulares cripto y bolsa del día · BeneficioDiario',
    description: 'Titulares del día sobre criptomonedas, bolsa e inteligencia artificial publicados por otros medios, con enlace a cada noticia original.',
    path: '/noticias',
  },
  en: {
    title: 'Daily crypto and stocks headlines · BeneficioDiario',
    description: 'Headlines of the day on crypto, stocks and artificial intelligence published by other media, with a link to each original story.',
    path: '/en/news',
  },
}

// Son titulares de otros medios: útiles para quien nos lee, pero no contenido nuestro. Por eso van
// con noindex, fuera del sitemap, sin datos estructurados de autoría y sin anuncios.
export const newsMeta = lang => ({ ...NEWS_META[lang], lang, noindex: true, image: SITE.logo, jsonLd: null })

export const INDEXABLE_ROUTES = [
  ...['es', 'en'].map(homeMeta),
  ...['es', 'en'].map(lang => ({ ...PAGES.velora[lang], lang,
    alternates: { es: PAGES.velora.es.path, en: PAGES.velora.en.path }, image: SITE.logo,
    jsonLd: documentJsonLd({ ...PAGES.velora[lang], label: 'Velora', lang }),
  })),
  ...blogPosts.flatMap(post => ['es', 'en'].filter(lang => post.content?.[lang]).map(lang => ({
    ...articleMeta(post, lang), lastmod: post.modifiedAt || articleDate(post),
  }))),
  ...DOCUMENT_PAGES.map(page => ({ ...page, title: documentTitle(page.title),
    lang: page.lang || 'es', lastmod: page.updated, image: SITE.logo, type: page.kind === 'guide' ? 'article' : 'website', jsonLd: documentJsonLd(page) })),
]

/** Páginas publicadas que no deben salir en buscadores. */
export const UNLISTED_ROUTES = ['es', 'en'].map(newsMeta)

export const NOT_FOUND_META = {
  title: 'Página no encontrada (404) · Beneficio Diario',
  description: 'Esta página no existe. Vuelve a Beneficio Diario o explora nuestras guías gratuitas sobre criptomonedas, airdrops e ingresos pasivos.',
  path: '/404', lang: 'es', noindex: true, canonical: false, jsonLd: null,
}

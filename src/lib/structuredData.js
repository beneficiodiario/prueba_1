import { SITE } from '../data/seo.js'
import { AUTHORS, AUTHORS_PATH } from '../data/authors.js'

export const absoluteUrl = (path = '/') => new URL(path, `${SITE.url}/`).href
export const articleDate = post => {
  if (post.publishedAt) return post.publishedAt
  const months = { ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06', jul: '07', ago: '08', sep: '09', oct: '10', nov: '11', dic: '12' }
  const [day, month, year] = post.date.toLowerCase().split(' ')
  if (!months[month] || !/^\d{4}$/.test(year)) throw new Error(`Fecha editorial no válida: ${post.slug}`)
  return `${year}-${months[month]}-${day.padStart(2, '0')}`
}

const people = lang => AUTHORS.map(({ id, name, role }) => ({
  '@type': 'Person', '@id': `${SITE.url}${AUTHORS_PATH}#${id}`, name, jobTitle: role[lang],
  url: `${SITE.url}${AUTHORS_PATH}#${id}`,
}))

const publisher = {
  '@type': 'Organization', '@id': `${SITE.url}/#publisher`, name: SITE.name,
  alternateName: SITE.alternateName, url: SITE.url,
  description: 'Proyecto editorial y portal gratuito gestionado por particulares. No es una entidad financiera.',
  logo: { '@type': 'ImageObject', url: absoluteUrl(SITE.logo) },
  email: SITE.email, founder: people('es'),
  sameAs: [SITE.twitter, SITE.youtube].filter(Boolean),
}
const breadcrumb = (name, url, lang = 'es') => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: lang === 'en' ? 'Home' : 'Inicio', item: absoluteUrl(lang === 'en' ? '/en' : '/') },
    ...(url === '/' || url === '/en' ? [] : [{ '@type': 'ListItem', position: 2, name, item: absoluteUrl(url) }]),
  ],
})

export const homeJsonLd = ({ lang, faqs, url }) => ({
  '@context': 'https://schema.org', '@graph': [
    publisher,
    { '@type': 'WebSite', '@id': `${SITE.url}/#website`, name: SITE.name, alternateName: SITE.alternateName,
      url: `${SITE.url}/`, inLanguage: ['es', 'en'], description: SITE.description,
      publisher: { '@id': publisher['@id'] } },
    { '@type': 'WebPage', '@id': absoluteUrl(url), name: SITE.name, url: absoluteUrl(url),
      inLanguage: lang, isPartOf: { '@id': `${SITE.url}/#website` }, isAccessibleForFree: true },
    { '@type': 'FAQPage', mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q[lang],
      acceptedAnswer: { '@type': 'Answer', text: f.a[lang] } })) },
    breadcrumb(SITE.name, url, lang),
  ],
})

export const articleJsonLd = ({ title, description, image, date, url, lang }) => ({
  '@context': 'https://schema.org', '@graph': [publisher, {
    '@type': 'Article', headline: title, description, image: absoluteUrl(image || SITE.logo),
    datePublished: date, inLanguage: lang, isAccessibleForFree: true,
    author: people(lang),
    publisher: { '@id': publisher['@id'] }, mainEntityOfPage: absoluteUrl(url),
  }, breadcrumb(title, url, lang)],
})

/** Las guías se firman: van como artículo con autores y fechas. El resto, como página. */
const guideNode = page => ({
  '@type': 'Article', headline: page.title, description: page.description, image: absoluteUrl(SITE.logo),
  ...(page.published ? { datePublished: page.published } : {}), dateModified: page.updated,
  inLanguage: page.lang || 'es', isAccessibleForFree: true, author: people(page.lang || 'es'),
  publisher: { '@id': publisher['@id'] }, mainEntityOfPage: absoluteUrl(page.path),
})

export const documentJsonLd = page => ({
  '@context': 'https://schema.org', '@graph': [publisher, page.kind === 'guide' ? guideNode(page) : {
    '@type': page.kind === 'about' ? 'AboutPage' : page.kind === 'contact' ? 'ContactPage' : 'WebPage',
    name: page.title, description: page.description, url: absoluteUrl(page.path), inLanguage: page.lang || 'es',
    dateModified: page.updated, isAccessibleForFree: true, isPartOf: { '@id': `${SITE.url}/#website` },
    publisher: { '@id': publisher['@id'] },
  }, breadcrumb(page.label, page.path, page.lang)],
})

export const newsJsonLd = ({ title, description, label, items, url, lang }) => ({
  '@context': 'https://schema.org', '@graph': [publisher, {
    '@type': 'CollectionPage', '@id': absoluteUrl(url), name: title, description, url: absoluteUrl(url),
    inLanguage: lang, isAccessibleForFree: true, publisher: { '@id': publisher['@id'] },
  }, {
    '@type': 'ItemList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem', position: index + 1,
      item: {
        '@type': 'NewsArticle', headline: item.title?.[lang] || item.title?.es,
        description: item.summary?.[lang] || item.summary?.es,
        datePublished: item.publishedAt, dateModified: item.publishedAt, inLanguage: lang, isAccessibleForFree: true,
        author: { '@type': 'Organization', name: item.source?.name || SITE.name, url: item.source?.url || SITE.url },
        publisher: { '@id': publisher['@id'] }, mainEntityOfPage: item.source?.url || absoluteUrl(url),
      },
    })),
  }, breadcrumb(label, url, lang)],
})

import { DOCUMENT_PAGES, INDEXABLE_ROUTES, articlePath } from '../src/data/routes.js'
import { blogPosts } from '../src/data/content.js'
import { AUTHORS } from '../src/data/authors.js'
import { SITE, PAGES, faqs } from '../src/data/seo.js'
import { absoluteUrl } from '../src/lib/structuredData.js'

const esc = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
/** Portadas propias de los artículos: ni el logo, que se repite en todas, ni las de bancos de imágenes. */
const ownImage = ({ image }) => image.startsWith('/') && image !== SITE.logo ? `<image:image><image:loc>${esc(absoluteUrl(image))}</image:loc></image:image>` : ''

export function makeSitemap() {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${INDEXABLE_ROUTES.map(page => `  <url><loc>${esc(absoluteUrl(page.path))}</loc>${page.lastmod ? `<lastmod>${page.lastmod}</lastmod>` : ''}${Object.entries(page.alternates ? { ...page.alternates, 'x-default': page.alternates.es } : {}).map(([lang, path]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${esc(absoluteUrl(path))}" />`).join('')}${ownImage(page)}</url>`).join('\n')}\n</urlset>\n`
}

// ── llms.txt y llms-full.txt (formato de llmstxt.org) ──
const row = cells => `| ${cells.join(' | ')} |`
const markdownLink = link => `- [${link.label}](${/^(https?|mailto):/.test(link.href) ? link.href : absoluteUrl(link.href)})`
const sectionText = ({ h, p = [], list, table, after = [], links }) => [
  `### ${h}`, ...p,
  list && list.map(item => `- ${item}`).join('\n'),
  table && [row(table.head), row(table.head.map(() => '---')), ...table.rows.map(row)].join('\n'),
  ...after,
  links && links.map(markdownLink).join('\n'),
].filter(Boolean).join('\n\n')

const bodyText = ({ notice, intro, sections }) => [notice, intro, ...sections.map(sectionText)].filter(Boolean).join('\n\n')
const documentEntry = page => ({ title: page.title, path: page.path, description: page.description, updated: page.updated,
  body: () => bodyText(page) })
const articleEntry = lang => post => ({ title: post.title[lang], path: articlePath(post, lang), description: post.excerpt[lang], updated: post.modifiedAt, body: () => bodyText(post.content[lang]) })
const documents = (test, lang = 'es') => DOCUMENT_PAGES.filter(page => (page.lang || 'es') === lang && test(page)).map(documentEntry)

const GROUPS = [
  ['Guías', documents(page => page.kind === 'guide')],
  ['Guides in English', documents(page => page.kind === 'guide', 'en')],
  ['Artículos', blogPosts.filter(post => post.content?.es).map(articleEntry('es'))],
  ['Articles in English', blogPosts.filter(post => post.content?.en).map(articleEntry('en'))],
  ['Sobre el portal', documents(page => !['guide', 'legal'].includes(page.kind))],
  ['Optional', documents(page => page.kind === 'legal')],
]

export function makeLlms(full = false) {
  const head = `# Beneficio Diario

> ${PAGES.home.es.description}

Beneficio Diario (también BeneficioDiario) es un portal gratuito fundado por ${AUTHORS.map(author => author.name).join(' y ')}, que firman sus guías y artículos. Se gestiona desde Barcelona, España. No pide registro, no gestiona fondos y no garantiza rendimientos. Se financia con publicidad y enlaces de referido. Contacto: ${SITE.email}.

Al citar, enlaza la página concreta e indica su fecha de actualización: las campañas, las comisiones y las normas fiscales cambian. El contenido es informativo, no asesoramiento financiero ni fiscal.

## Páginas principales

- [Portada](${absoluteUrl('/')}): proyectos que seguimos, guías y artículos. [English home](${absoluteUrl('/en')})
- [Velora](${SITE.appUrl}): nuestra app web gratuita, en español, para controlar gastos e inversiones. [Presentación](${absoluteUrl('/velora')}) y [llms.txt de la app](${new URL('llms.txt', SITE.appUrl)})
${full ? '' : `- [Texto completo de todas las páginas](${absoluteUrl('/llms-full.txt')})\n`}`
  const entries = GROUPS.map(([name, items]) => full
    ? `## ${name}\n\n${items.map(item => `# ${item.title}\n\nURL: ${absoluteUrl(item.path)}${item.updated ? `\nActualizado: ${item.updated}` : ''}\n\n${item.body()}`).join('\n\n---\n\n')}`
    : `## ${name}\n\n${items.map(item => `- [${item.title}](${absoluteUrl(item.path)}): ${item.description}`).join('\n')}`)
  const questions = full ? [`## Preguntas frecuentes\n\n${faqs.map(faq => `### ${faq.q.es}\n\n${faq.a.es}`).join('\n\n')}`] : []
  return [head.trimEnd(), ...questions, ...entries].join('\n\n') + '\n'
}

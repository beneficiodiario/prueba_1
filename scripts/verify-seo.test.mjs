import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { INDEXABLE_ROUTES, UNLISTED_ROUTES } from '../src/data/routes.js'
import { blogPosts } from '../src/data/content.js'
import news from '../src/data/news.json' with { type: 'json' }
import { ADSENSE } from '../src/config.js'
import { adsAllowed } from '../src/lib/adRoutes.js'
import { LEGAL_LINKS } from '../src/data/legalPages.js'
import { absoluteUrl } from '../src/lib/structuredData.js'
import { makeSitemap } from './seo-resources.mjs'
import { CONSENT_KEY, CONSENT_MAX_AGE, CONSENT_VERSION, getConsent, setConsent } from '../src/lib/consent.js'
import { sanitizeAnalyticsEvent } from '../src/lib/metrics.js'
import { createPreviewServer } from './preview-static.mjs'
import { AUTHORS } from '../src/data/authors.js'
import { REDIRECTS } from '../src/data/redirects.js'

const outputPath = path => resolve('dist', path === '/' ? 'index.html' : `${path.slice(1)}.html`)
const htmlByPath = new Map(INDEXABLE_ROUTES.map(page => [page.path, readFileSync(outputPath(page.path), 'utf8')]))

test('Cada URL indexable sirve su propio contenido completo y un solo conjunto de metadatos', () => {
  const titles = new Set()
  for (const page of INDEXABLE_ROUTES) {
    const html = htmlByPath.get(page.path)
    assert.equal((html.match(/<title>/g) || []).length, 1, page.path)
    assert.equal((html.match(/<h1\b/g) || []).length, 1, page.path)
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1, page.path)
    assert.ok(html.includes(`href="${absoluteUrl(page.path)}"`), page.path)
    assert.ok(html.includes(`<html lang="${page.lang}">`), page.path)
    assert.ok(!html.includes('data-msg=') && !html.includes('data-stck='), `Error SSR: ${page.path}`)
    assert.ok(!html.includes('noindex'), page.path)
    assert.ok(!html.includes('\0'), `Carácter nulo: ${page.path}`)
    assert.ok(!html.includes('googletagmanager.com/gtag') && !html.includes('<script async src="https://pagead2.'), page.path)
    const title = html.match(/<title>(.*?)<\/title>/)[1]
    assert.ok(!titles.has(title), `Título duplicado: ${page.path}`)
    titles.add(title)
    const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    assert.equal(jsonLd.length, 1, page.path)
    const graph = JSON.parse(jsonLd[0][1])['@graph']
    for (const node of graph) {
      if (node.datePublished) assert.match(node.datePublished, /^\d{4}-\d{2}-\d{2}$/)
    }
    for (const link of LEGAL_LINKS) assert.ok(html.includes(`href="${link.path}"`), `${page.path}: falta ${link.path}`)
  }
})

test('El sitemap solo contiene URLs existentes y traducciones reales, sin 404 ni fechas inventadas', () => {
  const xml = readFileSync('dist/sitemap.xml', 'utf8')
  assert.equal(xml, makeSitemap())
  assert.equal(xml, readFileSync('public/sitemap.xml', 'utf8'))
  const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])
  const images = [...xml.matchAll(/<image:loc>(.*?)<\/image:loc>/g)].map(match => new URL(match[1]))
  assert.ok(images.length >= 8)
  for (const image of images) assert.ok(image.origin === new URL(absoluteUrl('/')).origin && existsSync(resolve('dist', image.pathname.slice(1))), image.href)
  assert.equal(urls.length, INDEXABLE_ROUTES.length)
  assert.equal(new Set(urls).size, urls.length)
  assert.ok(!xml.includes('/404') && !xml.includes('<priority>') && !xml.includes('<changefreq>'))
  for (const page of INDEXABLE_ROUTES) {
    assert.ok(urls.includes(absoluteUrl(page.path)))
    for (const path of Object.values(page.alternates || {})) assert.ok(htmlByPath.has(path))
    if (page.lastmod) assert.match(page.lastmod, /^\d{4}-\d{2}-\d{2}$/)
  }
})

test('La 404 tiene contenido útil, noindex y no canonical hacia la portada', () => {
  const html = readFileSync('dist/404.html', 'utf8')
  assert.ok(html.includes('noindex, follow'))
  assert.ok(!html.includes('rel="canonical"'))
  assert.ok(!html.includes('hreflang='))
  assert.ok(html.includes('Esta página se ha salido del mapa.'))
  assert.ok(html.includes('href="/ingresos-pasivos"'))
  const config = JSON.parse(readFileSync('vercel.json'))
  assert.equal(config.cleanUrls, true)
  assert.equal(config.trailingSlash, false)
  assert.ok(!config.rewrites && !config.routes, 'Un catch-all convertiría las rutas inexistentes en soft 404')
})

test('Los enlaces internos apuntan a páginas, archivos y anclas realmente existentes', () => {
  for (const [path, html] of htmlByPath) {
    for (const match of html.matchAll(/\shref="([^"<>]+)"/g)) {
      const href = match[1].replaceAll('&amp;', '&')
      if (/^(https?:|mailto:|tel:|data:)/.test(href)) continue
      const url = new URL(href, absoluteUrl(path))
      const target = htmlByPath.get(url.pathname)
      if (target) {
        if (url.hash) assert.ok(target.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`), `${path}: ancla rota ${href}`)
      } else assert.ok(existsSync(resolve('dist', url.pathname.slice(1))) || existsSync(outputPath(url.pathname)), `${path}: enlace roto ${href}`)
    }
  }
})

test('El consentimiento caduca, rechaza valores antiguos y permite categorías independientes', () => {
  const savedStorage = globalThis.localStorage
  const values = new Map()
  globalThis.localStorage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) }
  try {
    assert.equal(getConsent(), null)
    values.set(CONSENT_KEY, 'accepted')
    assert.equal(getConsent(), null)
    const saved = setConsent({ analytics: true, advertising: false })
    assert.equal(getConsent().analytics, true)
    assert.equal(getConsent().advertising, false)
    assert.equal(saved.version, CONSENT_VERSION)
    const event = sanitizeAnalyticsEvent({ type: 'pageview', url: 'https://beneficiodiario.com/contacto?email=persona@example.com#privado' })
    assert.equal(event.url, 'https://beneficiodiario.com/contacto')
    assert.equal(sanitizeAnalyticsEvent({ type: 'pageview', url: 'https://beneficiodiario.com/persona@example.com?token=privado' }).url, 'https://beneficiodiario.com/404')
    setConsent({ analytics: false, advertising: true })
    assert.equal(sanitizeAnalyticsEvent({ type: 'pageview', url: 'https://beneficiodiario.com/' }), null)
    values.set(CONSENT_KEY, JSON.stringify({ ...saved, savedAt: Date.now() - CONSENT_MAX_AGE - 1000 }))
    assert.equal(getConsent(), null)
    values.set(CONSENT_KEY, JSON.stringify({ ...saved, analytics: 'true' }))
    assert.equal(getConsent(), null)
  } finally {
    if (savedStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = savedStorage
  }
})

test('HTTP local: páginas públicas 200, URL inexistente 404 y normalización de barra final', async () => {
  const server = createPreviewServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    for (const page of [...INDEXABLE_ROUTES, ...UNLISTED_ROUTES]) assert.equal((await fetch(`${base}${page.path}`)).status, 200, page.path)
    for (const path of ['/no-existe', '/blog/slug-inexistente', '/en/blog/missing', '/assets/missing.js']) {
      const result = await fetch(`${base}${path}`)
      assert.equal(result.status, 404, path)
      assert.ok((await result.text()).includes('noindex, follow'))
    }
    assert.equal((await fetch(`${base}/privacidad/`, { redirect: 'manual' })).status, 308)
    assert.equal((await fetch(`${base}/privacidad.html`, { redirect: 'manual' })).status, 308)
  } finally { await new Promise(resolve => server.close(resolve)) }
})

test('Guías: en los dos idiomas, firmadas, con fechas y con títulos que caben en el buscador', () => {
  const guides = INDEXABLE_ROUTES.filter(page => page.kind === 'guide')
  assert.ok(guides.length >= 14)
  for (const page of guides) {
    const html = htmlByPath.get(page.path)
    assert.ok(page.title.length <= 65, `Título largo (${page.title.length}): ${page.path}`)
    assert.ok(page.description.length >= 110 && page.description.length <= 165, `Descripción (${page.description.length}): ${page.path}`)
    const article = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(node => node['@type'] === 'Article')
    assert.deepEqual(article.author.map(author => author.name), AUTHORS.map(author => author.name))
    for (const author of AUTHORS) assert.ok(html.includes(`href="/sobre-beneficio-diario#${author.id}"`), page.path)
    if (page.published) assert.deepEqual(Object.keys(page.alternates), ['es', 'en'])
  }
})

test('AdSense: la cuenta se identifica en todas las páginas y no quedan huecos vacíos', () => {
  const tag = `<meta name="google-adsense-account" content="${ADSENSE.client}"`
  for (const [path, html] of [...htmlByPath, ...UNLISTED_ROUTES.map(page => [page.path, readFileSync(outputPath(page.path), 'utf8')])]) {
    assert.ok(html.includes(tag), path)
    assert.doesNotMatch(html, /Tu anuncio aquí|Your ad here/i, path)
    if (adsAllowed(path)) assert.doesNotMatch(html, /Próximamente|Coming soon/i, path)
  }
  assert.ok(readFileSync('dist/ads.txt', 'utf8').includes(`google.com, ${ADSENSE.client.replace('ca-', '')}, DIRECT, f08c47fec0942fa0`))
  for (const path of ['/', '/en', '/perp-dex', '/en/blog/top-5-criptos-2020-balance']) assert.ok(adsAllowed(path), path)
  for (const path of ['/noticias', '/en/news', '/privacidad', '/contacto', '/velora', '/no-existe']) assert.ok(!adsAllowed(path), path)
})

test('Los titulares de otros medios no se indexan ni copian el texto de la noticia', () => {
  const xml = readFileSync('dist/sitemap.xml', 'utf8')
  for (const page of UNLISTED_ROUTES) {
    const html = readFileSync(outputPath(page.path), 'utf8')
    assert.ok(html.includes('noindex, follow'), page.path)
    assert.ok(!html.includes('application/ld+json'), page.path)
    assert.ok(!xml.includes(`${absoluteUrl(page.path)}<`), page.path)
    for (const { summary } of news.items) {
      const text = summary?.[page.lang]
      if (text) assert.ok(!html.includes(text.slice(0, 60)), `${page.path}: ${text.slice(0, 60)}`)
    }
  }
})

test('Artículos: texto propio suficiente, corrección a la vista y las dos versiones iguales', () => {
  const words = ({ intro, sections }) => [intro, ...sections.flatMap(s => [s.h, ...s.p || [], ...s.list || [], ...s.after || [], ...(s.table ? s.table.rows.flat() : [])])].join(' ').split(/\s+/).length
  for (const post of blogPosts) {
    for (const lang of ['es', 'en']) {
      const html = htmlByPath.get(`${lang === 'en' ? '/en' : ''}/blog/${post.slug}`)
      assert.ok(words(post.content[lang]) >= 400, `${post.slug} ${lang}: ${words(post.content[lang])} palabras`)
      assert.ok(html.includes(`dateTime="${post.modifiedAt}"`) || html.includes(`datetime="${post.modifiedAt}"`), post.slug)
      assert.ok(post.content[lang].notice && post.excerpt[lang].length >= 110 && post.excerpt[lang].length <= 165, `${post.slug} ${lang}: ${post.excerpt[lang].length}`)
      assert.ok((post.seoTitle || post.title)[lang].length <= 65, post.slug)
    }
    const shape = lang => post.content[lang].sections.map(s => [s.p?.length, s.list?.length, s.table?.rows.length, s.links?.length])
    assert.deepEqual(shape('es'), shape('en'), post.slug)
  }
})

test('robots.txt deja entrar a los buscadores de IA y llms.txt enlaza todas las guías', () => {
  const robots = readFileSync('dist/robots.txt', 'utf8')
  for (const bot of ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'Claude-SearchBot', 'Claude-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'CCBot']) assert.ok(robots.includes(`User-agent: ${bot}`), bot)
  assert.ok(!/^Disallow: \S/m.test(robots))
  assert.ok(robots.includes('Sitemap: https://beneficiodiario.com/sitemap.xml'))
  const short = readFileSync('dist/llms.txt', 'utf8'), full = readFileSync('dist/llms-full.txt', 'utf8')
  for (const page of INDEXABLE_ROUTES.filter(page => page.kind === 'guide')) {
    assert.ok(short.includes(`](${absoluteUrl(page.path)})`), page.path)
    for (const section of page.sections) assert.ok(full.includes(`### ${section.h}`), `${page.path}: ${section.h}`)
  }
})

test('La web no promete rentabilidad ni niega la analítica que usa', () => {
  for (const path of ['/', '/en', '/privacidad', '/cookies']) {
    const html = htmlByPath.get(path)
    assert.doesNotMatch(html, /proyectos (cripto )?rentables|inversión rentable|mejores proyectos|web referente|profitable|best crypto projects|generate income intelligently/i, path)
    assert.doesNotMatch(html, /No (cargamos|habilitamos) Google Analytics|do not load Google Analytics/i, path)
  }
})

test('Los artículos retirados redirigen con 301 a una página viva, igual en Vercel, Apache y local', async () => {
  const vercel = JSON.parse(readFileSync('vercel.json')).redirects
  const apache = readFileSync('public/.htaccess', 'utf8')
  const server = createPreviewServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    for (const { from, to } of REDIRECTS) {
      assert.ok(htmlByPath.has(to) && !htmlByPath.has(from), from)
      assert.ok(vercel.some(rule => rule.source === from && rule.destination === to && rule.permanent), `vercel.json: ${from}`)
      assert.ok(apache.includes(`RewriteRule ^${from.slice(1)}/?$ ${to} [R=301,L]`), `.htaccess: ${from}`)
      const response = await fetch(`http://127.0.0.1:${server.address().port}${from}`, { redirect: 'manual' })
      assert.deepEqual([response.status, response.headers.get('location')], [301, to])
    }
  } finally { await new Promise(resolve => server.close(resolve)) }
})

test('Artículos: todos sus enlaces de referido, fechas, imagen descrita y lecturas relacionadas', () => {
  for (const post of blogPosts) {
    for (const lang of ['es', 'en']) {
      const path = `${lang === 'en' ? '/en' : ''}/blog/${post.slug}`
      const html = htmlByPath.get(path)
      for (const link of [post.refLink, post.extraRefLink].filter(Boolean)) assert.ok(html.includes(`href="${link}" target="_blank" rel="noopener noreferrer sponsored"`), `${path}: ${link}`)
      assert.match(html, /<meta property="article:published_time" content="\d{4}-\d{2}-\d{2}" \/>/, path)
      assert.ok(html.includes(`<meta property="article:modified_time" content="${post.modifiedAt}" />`), path)
      assert.ok(html.includes(`<meta property="og:image:alt" content="${post.imageAlt[lang]}" />`) && html.includes(`alt="${post.imageAlt[lang]}"`), path)
      for (const guide of post.related) {
        const page = INDEXABLE_ROUTES.find(route => route.lang === lang && route.alternates?.es === guide)
        assert.ok(page && html.includes(`href="${page.path}"`), `${path}: ${guide}`)
      }
    }
  }
})

test('La portada declara los proyectos abiertos y cada uno lleva a su tarjeta', () => {
  for (const path of ['/', '/en']) {
    const html = htmlByPath.get(path)
    const list = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(node => node['@type'] === 'ItemList')
    assert.deepEqual(list.itemListElement.map(item => item.name).sort(), ['Onchain.cc', 'RISEx', 'TxFlow', 'VOID Network'])
    for (const item of list.itemListElement) assert.ok(html.includes(`id="${new URL(item.url).hash.slice(1)}"`), item.url)
  }
})

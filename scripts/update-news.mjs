// ════════════════════════════════════════════════════════════════
//  scripts/update-news.mjs
//  Trae las noticias más destacadas del día (cripto + bolsa) desde
//  varias fuentes RSS, las puntúa por recencia + palabras clave, las
//  dedupe y guarda las 6 mejores en src/data/news.json.
//  Pensado para correr en GitHub Actions todas las mañanas.
// ════════════════════════════════════════════════════════════════

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(__dirname, '../src/data/news.json')

// Fuentes priorizadas en español (el sitio es ES). Si alguna cae, el resto
// cubre. Los feeds EN quedan como respaldo; si entran, se muestran igual.
const SOURCES = [
  { name: 'CriptoNoticias',   url: 'https://www.criptonoticias.com/feed/',       category: 'crypto', lang: 'es' },
  { name: 'BeInCrypto ES',    url: 'https://es.beincrypto.com/feed/',            category: 'crypto', lang: 'es' },
  { name: 'DiarioBitcoin',    url: 'https://www.diariobitcoin.com/feed/',        category: 'crypto', lang: 'es' },
  { name: 'Bolsamanía',       url: 'https://www.bolsamania.com/noticias-de-bolsa-feed.xml', category: 'stocks', lang: 'es' },
  { name: 'Expansión',        url: 'https://e00-expansion.uecdn.es/rss/mercados.xml', category: 'stocks', lang: 'es' },
  // Respaldo en inglés si las ES fallan
  { name: 'Decrypt',          url: 'https://decrypt.co/feed',          category: 'crypto', lang: 'en' },
  { name: 'CoinDesk',         url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', category: 'crypto', lang: 'en' },
  { name: 'MarketWatch',      url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', category: 'stocks', lang: 'en' },
]

// Puntuación extra para palabras clave que nos importan
const HOT_KEYWORDS = [
  'bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'sol',
  'fed', 'inflation', 'inflación', 'inflacion', 'rates', 'tipos',
  's&p', 'sp500', 'nasdaq', 'dow jones', 'ipo',
  'quantum', 'cuántic', 'cuantic', 'hack', 'exploit',
  'etf', 'listing', 'airdrop', 'halving',
  'perp dex', 'perpetual', 'risex', 'txflow', 'onchain.cc',
  'void network', 'grvt', 'delta neutral',
  'recession', 'recesión', 'crash', 'rally', 'all-time high', 'máximo histórico',
]

async function fetchFeed({ name, url, category, lang }) {
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': 'BeneficioDiario News Bot (+https://beneficiodiario.com)',
        'accept': 'application/rss+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const xml = await res.text()
    const items = parseFeed(xml)
    return items.map(item => ({ ...item, source: { name, url: item.link }, category, lang }))
  } catch (err) {
    console.error(`[fetch] ${name}: ${err.message}`)
    return []
  }
}

function parseFeed(xml) {
  const items = []
  const isAtom = /<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml)
  const tag = isAtom ? 'entry' : 'item'
  const blockRe = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g')
  let match
  while ((match = blockRe.exec(xml)) !== null) {
    const chunk = match[1]
    const title = extract(chunk, 'title')
    let link = ''
    if (isAtom) {
      link = chunk.match(/<link[^>]*href="([^"]+)"/)?.[1] || ''
    } else {
      link = extract(chunk, 'link')
    }
    const pubDate = isAtom
      ? (extract(chunk, 'published') || extract(chunk, 'updated'))
      : (extract(chunk, 'pubDate') || extract(chunk, 'dc:date'))
    const description = extract(chunk, 'description')
      || extract(chunk, 'summary')
      || extract(chunk, 'content:encoded')
      || extract(chunk, 'content')
    if (title && link) {
      items.push({
        title: clean(title),
        link: link.trim(),
        pubDate: (pubDate || '').trim(),
        description: clean(description),
      })
    }
    if (items.length >= 15) break
  }
  return items
}

function extract(xml, tag) {
  const escaped = tag.replace(/:/g, '\\:')
  const m = xml.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, 'i'))
  return m ? m[1] : ''
}

function clean(s) {
  return decodeHtml(stripTags(stripCdata(s || ''))).replace(/\s+/g, ' ').trim()
}

function stripCdata(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, '')
}

function decodeHtml(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ')
    .replace(/&Aacute;/g, 'Á').replace(/&Eacute;/g, 'É').replace(/&Iacute;/g, 'Í')
    .replace(/&Oacute;/g, 'Ó').replace(/&Uacute;/g, 'Ú').replace(/&Ntilde;/g, 'Ñ')
    .replace(/&uuml;/g, 'ü').replace(/&euro;/g, '€').replace(/&hellip;/g, '…')
    .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&rsquo;/g, '’').replace(/&lsquo;/g, '‘')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
      try { return String.fromCodePoint(parseInt(n, 16)) } catch { return '' }
    })
    .replace(/&#(\d+);/g, (_, n) => {
      try { return String.fromCodePoint(parseInt(n, 10)) } catch { return '' }
    })
}

function slugify(s) {
  return s.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item'
}

function scoreItem(item) {
  const text = (item.title + ' ' + item.description).toLowerCase()
  const parsedDate = new Date(item.pubDate)
  const hoursOld = isNaN(parsedDate.getTime())
    ? 48
    : (Date.now() - parsedDate.getTime()) / (1000 * 60 * 60)
  let score = Math.max(0, 48 - hoursOld)
  HOT_KEYWORDS.forEach(k => { if (text.includes(k)) score += 6 })
  // Penaliza títulos muy cortos (menos informativos)
  if (item.title.length < 25) score -= 4
  // El sitio es ES: priorizamos fuentes ES para no mostrar titulares en inglés
  if (item.lang === 'es') score += 25
  return score
}

function importance(score) {
  if (score > 50) return 'high'
  if (score > 30) return 'medium'
  return 'normal'
}

function truncate(s, n) {
  if (!s) return ''
  if (s.length <= n) return s
  return s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'
}

async function main() {
  const now = new Date().toISOString()
  const all = (await Promise.all(SOURCES.map(fetchFeed))).flat()

  if (!all.length) {
    console.error('[news] Ninguna fuente respondió. Se mantiene el news.json anterior.')
    process.exit(1)
  }

  // Dedupe por slug corto del título
  const seen = new Set()
  const unique = []
  for (const item of all) {
    const key = slugify(item.title).slice(0, 40)
    if (!key || seen.has(key)) continue
    seen.add(key)
    unique.push({ ...item, score: scoreItem(item) })
  }

  unique.sort((a, b) => b.score - a.score)

  // Balanceo: 4 cripto + 2 bolsa (como mucho)
  const crypto = unique.filter(x => x.category === 'crypto').slice(0, 4)
  const stocks = unique.filter(x => x.category === 'stocks').slice(0, 2)
  const top = [...crypto, ...stocks]
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)

  // Si una noticia ES comparte categoría con una EN y ambas tratan lo mismo,
  // la ES ya ganó por el bonus de idioma arriba; no hace falta más filtrado.

  const items = top.map(item => {
    const title = truncate(item.title, 140)
    const summary = truncate(item.description, 260)
    const isoDate = (() => {
      try { return new Date(item.pubDate).toISOString() } catch { return now }
    })()
    const bothLangs = { es: title, en: title }
    const bothSum   = { es: summary, en: summary }
    return {
      id: slugify(item.title).slice(0, 60),
      category: item.category,
      importance: importance(item.score),
      title: bothLangs,
      summary: bothSum,
      source: { name: item.source.name, url: item.link },
      publishedAt: isoDate,
      tags: [],
    }
  })

  const out = {
    version: 1,
    updatedAt: now,
    note: 'Este archivo se regenera a diario desde scripts/update-news.mjs vía GitHub Actions. No editar a mano salvo para corregir contenido.',
    items,
  }

  writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8')
  console.log(`[news] ${items.length} items escritos en ${OUT}`)
  console.log(items.map(it => ` · [${it.category}] ${it.title.es} (${it.source.name})`).join('\n'))
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})

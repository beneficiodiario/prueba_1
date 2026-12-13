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
// Categorías:
//   crypto · cripto y DeFi
//   stocks · bolsa, mercados tradicionales y ETFs
//   ai     · inteligencia artificial y tecnología
//   world  · política y actualidad internacional
const SOURCES = [
  // ── Cripto ────────────────────────────────────────────────────
  { name: 'CriptoNoticias',   url: 'https://www.criptonoticias.com/feed/',                              category: 'crypto', lang: 'es' },
  { name: 'BeInCrypto ES',    url: 'https://es.beincrypto.com/feed/',                                   category: 'crypto', lang: 'es' },
  { name: 'DiarioBitcoin',    url: 'https://www.diariobitcoin.com/feed/',                               category: 'crypto', lang: 'es' },
  // ── Bolsa + ETFs ──────────────────────────────────────────────
  { name: 'Expansión',        url: 'https://e00-expansion.uecdn.es/rss/mercados.xml',                   category: 'stocks', lang: 'es' },
  { name: 'Cinco Días',       url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/portada', category: 'stocks', lang: 'es' },
  // ── IA y tecnología ───────────────────────────────────────────
  { name: 'Genbeta',          url: 'https://feeds.weblogssl.com/genbeta',                               category: 'ai',     lang: 'es' },
  { name: 'Hipertextual',     url: 'https://hipertextual.com/feed',                                     category: 'ai',     lang: 'es' },
  { name: 'Xataka',           url: 'https://www.xataka.com/tag/inteligencia-artificial/rss2.xml',       category: 'ai',     lang: 'es' },
  // ── Mundo / internacional ─────────────────────────────────────
  { name: 'BBC Mundo',        url: 'https://feeds.bbci.co.uk/mundo/rss.xml',                            category: 'world',  lang: 'es' },
  { name: 'El País Mundo',    url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada', category: 'world', lang: 'es' },
  { name: 'DW Español',       url: 'https://rss.dw.com/rdf/rss-sp-all',                                 category: 'world',  lang: 'es' },
  // ── Respaldo en inglés si las ES fallan ───────────────────────
  { name: 'Decrypt',          url: 'https://decrypt.co/feed',                                           category: 'crypto', lang: 'en' },
  { name: 'MarketWatch',      url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories',        category: 'stocks', lang: 'en' },
  { name: 'MIT Tech Review',  url: 'https://www.technologyreview.com/feed/',                            category: 'ai',     lang: 'en' },
]

// Filtros estrictos por categoría: los feeds "ai" y "stocks" vienen de
// medios tech/finanzas generales, así que solo entran si el título o el
// resumen contienen al menos una palabra clave del tema. Usamos \b para
// evitar falsos positivos (p.ej. "ia" dentro de "psicología").
const AI_FILTER = [
  'ia', 'ai', 'inteligencia artificial', 'openai', 'chatgpt', 'claude',
  'gpt', 'gpt4', 'llm', 'llms', 'gemini', 'anthropic', 'copilot',
  'perplexity', 'nvidia', 'deepmind', 'mistral', 'sora',
  'red neuronal', 'redes neuronales', 'deep learning', 'machine learning',
  'aprendizaje automático', 'modelo de lenguaje', 'generative ai',
  'ia generativa', 'agente de ia', 'ai agent', 'robot', 'robotica',
  'robótica', 'agi', 'chip de ia',
]
const STOCKS_FILTER = [
  'bolsa', 'ibex', 'ibex 35', 'nasdaq', 'dow jones', 's&p', 'sp500',
  'acción', 'acciones', 'etf', 'etfs', 'fed', 'bce', 'reserva federal',
  'tipos de interés', 'tasa de interés', 'inflación', 'mercados',
  'cotización', 'wall street', 'dividendo', 'ipo', 'opa', 'inversión',
  'inversor', 'broker', 'ebitda', 'moody', 'fitch', 'bono', 'bonos',
  'deuda pública', 'inversores', 'resultados', 'beneficio neto',
  'rentabilidad', 'ganancias', 'alquiler', 'inmobiliario', 'inmuebles',
]
const CRYPTO_FILTER = [
  'bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'sol', 'xrp', 'ripple',
  'cripto', 'criptomoneda', 'criptomonedas', 'blockchain', 'nft', 'defi',
  'dapp', 'wallet', 'exchange', 'binance', 'coinbase', 'okx', 'kraken',
  'token', 'altcoin', 'stablecoin', 'web3', 'airdrop', 'halving',
  'minería', 'validador', 'staking', 'perp dex', 'perpetual',
  'risex', 'txflow', 'onchain.cc', 'void network', 'grvt',
]

// Escapa metacaracteres y arma un regex con \b alrededor
function keywordRegex(words) {
  const esc = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`\\b(${esc.join('|')})\\b`, 'i')
}
const AI_RE = keywordRegex(AI_FILTER)
const STOCKS_RE = keywordRegex(STOCKS_FILTER)
const CRYPTO_RE = keywordRegex(CRYPTO_FILTER)

function matchesTopic(item, re) {
  const text = (item.title || '') + ' ' + (item.description || '')
  return re.test(text)
}

// Puntuación extra para palabras clave que nos importan
const HOT_KEYWORDS = [
  // Cripto
  'bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'sol', 'xrp', 'ripple',
  'etf', 'listing', 'airdrop', 'halving', 'hack', 'exploit',
  'perp dex', 'perpetual', 'risex', 'txflow', 'onchain.cc',
  'void network', 'grvt', 'delta neutral',
  // Bolsa / macro
  'fed', 'inflation', 'inflación', 'inflacion', 'rates', 'tipos',
  's&p', 'sp500', 'nasdaq', 'dow jones', 'ipo', 'bce',
  'recession', 'recesión', 'crash', 'rally',
  'all-time high', 'máximo histórico', 'récord',
  // IA
  'ia', 'inteligencia artificial', 'openai', 'chatgpt', 'gpt-',
  'claude', 'anthropic', 'gemini', 'google ai', 'meta ai',
  'llm', 'modelo', 'agi', 'copilot', 'nvidia',
  // Mundo / política
  'trump', 'putin', 'biden', 'xi jinping', 'guerra',
  'ucrania', 'rusia', 'israel', 'palestina', 'gaza',
  'china', 'eeuu', 'estados unidos', 'otan', 'onu',
  'sánchez', 'elecciones', 'cumbre', 'quantum', 'cuántic', 'cuantic',
]

async function fetchFeed({ name, url, category, lang }) {
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; BeneficioDiarioBot/1.0; +https://beneficiodiario.com)',
        'accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const xml = await res.text()
    const items = parseFeed(xml)
    console.log(`[fetch] ${name}: ${items.length} items`)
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
    // Filtro estricto por categoría: si el feed se declara de un tema
    // pero la noticia no lo trata, se descarta. Para "crypto" y "stocks"
    // además intentamos re-categorizar si la otra pega mejor.
    if (item.category === 'crypto' && !matchesTopic(item, CRYPTO_RE)) {
      if (matchesTopic(item, STOCKS_RE)) item.category = 'stocks'
      else continue
    }
    if (item.category === 'stocks' && !matchesTopic(item, STOCKS_RE)) {
      if (matchesTopic(item, CRYPTO_RE)) item.category = 'crypto'
      else continue
    }
    if (item.category === 'ai' && !matchesTopic(item, AI_RE)) continue
    unique.push({ ...item, _key: key, score: scoreItem(item) })
  }

  unique.sort((a, b) => b.score - a.score)

  // Balanceo por categoría: hasta 3 cripto, 2 de bolsa/ETF, 2 de IA, 2 de
  // mundo. Rellenamos a 8 con las mejor puntuadas de cualquier categoría.
  // Usamos _key (slug del título) como clave única porque el id final del
  // item todavía no se ha calculado en este punto.
  const byCat = cat => unique.filter(x => x.category === cat)
  const chosen = new Map()
  const pick = item => {
    if (!item._key) return
    if (chosen.has(item._key)) return
    chosen.set(item._key, item)
  }
  byCat('crypto').slice(0, 3).forEach(pick)
  byCat('stocks').slice(0, 2).forEach(pick)
  byCat('ai').slice(0, 2).forEach(pick)
  byCat('world').slice(0, 2).forEach(pick)
  // Si alguna categoría no trajo nada, completamos con el resto por puntuación
  for (const item of unique) {
    if (chosen.size >= 8) break
    pick(item)
  }
  const top = Array.from(chosen.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)

  const items = top.map(item => {
    const title = truncate(item.title, 140)
    const summary = truncate(item.description, 260)
    const isoDate = (() => {
      try { return new Date(item.pubDate).toISOString() } catch { return now }
    })()
    const bothLangs = { es: title, en: title }
    const bothSum   = { es: summary, en: summary }
    return {
      id: slugify(item.title).slice(0, 60) || `item-${item.category}-${top.indexOf(item)}`,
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

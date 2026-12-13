// ════════════════════════════════════════════════════════════════════
//  Bot de Telegram para BeneficioDiario
//  Lee src/data/news.json, filtra las noticias que aún no se han
//  enviado (comparando contra scripts/telegram-sent.json) y las publica
//  una a una en el canal configurado. Sin librerías externas: fetch
//  directo a la API de Telegram.
//
//  Uso en el workflow:
//    TELEGRAM_BOT_TOKEN=xxx TELEGRAM_CHAT_ID=@BeneficioDiarioCanal \
//      node scripts/post-to-telegram.mjs
//
//  Variables obligatorias:
//    TELEGRAM_BOT_TOKEN  Token que da @BotFather al crear el bot
//    TELEGRAM_CHAT_ID    @usuario del canal (público) o -100xxxx (privado)
//
//  Variables opcionales:
//    TELEGRAM_MAX_ITEMS  Máximo de noticias por tirada (por defecto 4,
//                        así no se "spammea" el canal de golpe)
//    TELEGRAM_TOPIC_ID   Si el canal es un supergroup con topics y
//                        quieres postear en un tema concreto (p.ej.
//                        "Noticias"), pon aquí su message_thread_id
//    SITE_URL            URL base de la web para construir enlaces
//                        (por defecto https://beneficiodiario.com)
// ════════════════════════════════════════════════════════════════════

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')
const NEWS_PATH = path.join(ROOT, 'src', 'data', 'news.json')
const SENT_PATH = path.join(__dirname, 'telegram-sent.json')

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
const CHAT_ID = process.env.TELEGRAM_CHAT_ID
const TOPIC_ID = process.env.TELEGRAM_TOPIC_ID
const MAX_ITEMS = Number(process.env.TELEGRAM_MAX_ITEMS || 4)
const SITE_URL = (process.env.SITE_URL || 'https://beneficiodiario.com').replace(/\/$/, '')
const DRY_RUN = process.argv.includes('--dry-run')

if (!BOT_TOKEN || !CHAT_ID) {
  console.error('[telegram] Faltan TELEGRAM_BOT_TOKEN y/o TELEGRAM_CHAT_ID; saliendo sin hacer nada')
  process.exit(0) // no rompemos el workflow: solo avisamos
}

// Mantiene a raya el tamaño del fichero de "ya enviado": si hay más
// de este número de ids, descartamos los más antiguos.
const SENT_CAP = 500

const CATEGORY_LABEL = {
  crypto: '🟡 Cripto',
  stocks: '🔵 Bolsa',
  ai:     '🟣 IA',
  world:  '🌍 Mundo',
}

// Telegram exige escapar caracteres para parse_mode MarkdownV2.
function escapeMd(s = '') {
  return String(s).replace(/([_\*\[\]\(\)~`>#+\-=|{}\.!\\])/g, '\\$1')
}

async function readJson(p, fallback) {
  try {
    const raw = await readFile(p, 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    if (err.code === 'ENOENT') return fallback
    throw err
  }
}

async function sendMessage({ title, summary, category, sourceName, sourceUrl }) {
  const label = CATEGORY_LABEL[category] || '📰 Destacada'
  const lines = [
    `*${label}*`,
    '',
    `*${escapeMd(title)}*`,
  ]
  if (summary) lines.push('', escapeMd(summary))
  if (sourceName) lines.push('', `_Fuente: ${escapeMd(sourceName)}_`)
  const text = lines.join('\n')

  const inline = {
    inline_keyboard: [[
      ...(sourceUrl ? [{ text: '📄 Leer en la fuente', url: sourceUrl }] : []),
      { text: '🗞 Todas las noticias', url: `${SITE_URL}/noticias` },
    ]],
  }

  const body = {
    chat_id: CHAT_ID,
    text,
    parse_mode: 'MarkdownV2',
    disable_web_page_preview: false,
    reply_markup: inline,
  }
  if (TOPIC_ID) body.message_thread_id = Number(TOPIC_ID)

  if (DRY_RUN) {
    console.log('[dry-run] enviaría:\n' + text + '\n---')
    return { ok: true, result: { message_id: 0 } }
  }

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (!res.ok || !json.ok) {
    const descr = json.description || res.statusText
    throw new Error(`Telegram API ${res.status}: ${descr}`)
  }
  return json
}

async function main() {
  const news = await readJson(NEWS_PATH, null)
  if (!news?.items?.length) {
    console.log('[telegram] news.json vacío, nada que enviar')
    return
  }

  const sentStore = await readJson(SENT_PATH, { ids: [] })
  const sentSet = new Set(sentStore.ids)

  const pending = news.items.filter(it => it?.id && !sentSet.has(it.id))
  if (!pending.length) {
    console.log('[telegram] todas las noticias actuales ya se han enviado')
    return
  }

  const toSend = pending.slice(0, MAX_ITEMS)
  console.log(`[telegram] enviando ${toSend.length} de ${pending.length} noticias pendientes`)

  const sentNow = []
  for (const item of toSend) {
    try {
      await sendMessage({
        title: item.title?.es || item.title || '',
        summary: item.summary?.es || item.summary || '',
        category: item.category,
        sourceName: item.source?.name,
        sourceUrl: item.source?.url,
      })
      sentNow.push(item.id)
      console.log(` ✓ ${item.id}`)
      // Un respiro para no chocar con el rate-limit (20 msg/min en canales)
      await new Promise(r => setTimeout(r, 1200))
    } catch (err) {
      console.error(` ✗ ${item.id}: ${err.message}`)
      // Si uno falla seguimos con el siguiente — no abortamos la tirada
    }
  }

  if (DRY_RUN) {
    console.log(`[telegram] dry-run: no se actualiza el fichero de enviados`)
    return
  }

  // Persistimos los enviados. Cap para no crecer indefinidamente.
  const newIds = [...sentStore.ids, ...sentNow]
  const trimmed = newIds.slice(Math.max(0, newIds.length - SENT_CAP))
  await writeFile(SENT_PATH, JSON.stringify({ ids: trimmed }, null, 2) + '\n')
  console.log(`[telegram] ${sentNow.length} enviadas; registro actualizado (${trimmed.length} ids)`)
}

main().catch(err => {
  console.error('[telegram] ERROR:', err.message)
  process.exit(1)
})

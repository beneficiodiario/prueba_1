// ════════════════════════════════════════════════════════════════════
//  Diagnóstico: pide a Telegram la lista de chats donde ha recibido
//  actividad el bot recientemente (getUpdates) y la imprime bien
//  formateada para que podamos sacar el chat_id del grupo y el
//  message_thread_id del tema "Noticias" sin tener que pelearnos con
//  bots externos tipo @userinfobot.
//
//  Instrucciones para el usuario:
//    1. Asegúrate de que el bot está en el grupo como admin.
//    2. Escribe unos cuantos mensajes en el grupo: uno en el chat
//       general y otro dentro del tema "Noticias".
//    3. Lanza el workflow "Telegram diag" desde la pestaña Actions.
//    4. En el log verás algo como:
//
//       Chat "Mi Grupo"
//         chat_id          : -1001234567890
//         type             : supergroup
//         thread_id (tema) : 5  (nombre: "Noticias")
//         thread_id (tema) : 1  (nombre: "General")
// ════════════════════════════════════════════════════════════════════

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN
if (!BOT_TOKEN) {
  console.error('Falta TELEGRAM_BOT_TOKEN en el entorno')
  process.exit(1)
}

async function tg(method, params = {}) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  })
  const json = await res.json()
  if (!res.ok || !json.ok) {
    throw new Error(`${method}: ${json.description || res.statusText}`)
  }
  return json.result
}

async function main() {
  const me = await tg('getMe')
  console.log(`\n== Bot activo ==`)
  console.log(`  username : @${me.username}`)
  console.log(`  id       : ${me.id}`)
  console.log(`  name     : ${me.first_name}`)

  const updates = await tg('getUpdates', { limit: 100, timeout: 0 })
  if (!updates.length) {
    console.log('\n⚠  Sin updates recientes. Escribe algún mensaje en el grupo/tema donde quieres publicar y vuelve a lanzar.')
    console.log('   (Telegram guarda solo los últimos ~24 h de updates que el bot no haya consumido.)')
    return
  }

  // Agrupamos por chat para presentarlo legible.
  const chats = new Map()
  for (const u of updates) {
    const msg = u.message || u.channel_post || u.edited_message || u.edited_channel_post
    if (!msg?.chat) continue
    const c = msg.chat
    if (!chats.has(c.id)) {
      chats.set(c.id, {
        id: c.id,
        type: c.type,
        title: c.title || c.username || `${c.first_name || ''} ${c.last_name || ''}`.trim(),
        username: c.username,
        threads: new Map(),
      })
    }
    const entry = chats.get(c.id)
    const threadId = msg.message_thread_id
    if (threadId && !entry.threads.has(threadId)) {
      // El nombre del tema a veces viene en forum_topic_created del propio tema;
      // si no, ponemos "(sin nombre)".
      let name = '(sin nombre)'
      if (msg.reply_to_message?.forum_topic_created?.name) {
        name = msg.reply_to_message.forum_topic_created.name
      } else if (msg.forum_topic_created?.name) {
        name = msg.forum_topic_created.name
      }
      entry.threads.set(threadId, name)
    }
  }

  console.log(`\n== Chats donde el bot ha recibido actividad ==`)
  for (const entry of chats.values()) {
    console.log(`\n• ${entry.title}`)
    console.log(`    chat_id   : ${entry.id}`)
    console.log(`    type      : ${entry.type}`)
    if (entry.username) console.log(`    @username : @${entry.username}`)
    if (entry.threads.size) {
      console.log(`    temas (message_thread_id):`)
      for (const [tid, name] of entry.threads.entries()) {
        console.log(`      · ${tid}  → ${name}`)
      }
    }
  }

  console.log(`\n→ Pon el chat_id en el secret TELEGRAM_CHAT_ID.`)
  console.log(`→ Si quieres publicar sólo en un tema, pon su id en TELEGRAM_TOPIC_ID.`)
}

main().catch(err => {
  console.error('[telegram-diag] ERROR:', err.message)
  process.exit(1)
})

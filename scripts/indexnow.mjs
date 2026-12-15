// Avisa a los buscadores de IndexNow (Bing, Yandex, Seznam, Naver…) de las páginas que han cambiado.
// Uso: node scripts/indexnow.mjs <https://dominio> [--all]
// La clave es pública a propósito: demuestra que el dominio es nuestro porque se sirve en /<clave>.txt.
const KEY = 'b7792823997e339d84fea9f6aba8d58b'
const DAYS = 3
// Estas cambian a diario con las noticias y no llevan <lastmod>.
const ALWAYS = ['/noticias', '/en/news']

const [origin, flag] = process.argv.slice(2)
const { host } = new URL(origin)

async function get(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} al leer ${url}`)
  return response.text()
}

const served = (await get(`${origin}/${KEY}.txt`)).trim()
if (served !== KEY) throw new Error(`La clave que sirve ${host} no coincide`)

const xml = await get(`${origin}/sitemap.xml`)
const since = Date.now() - DAYS * 24 * 60 * 60 * 1000
const urlList = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, entry]) => {
  const loc = entry.match(/<loc>(.*?)<\/loc>/)[1].trim()
  const lastmod = entry.match(/<lastmod>(.*?)<\/lastmod>/)?.[1]
  const changed = ALWAYS.includes(new URL(loc).pathname) || (lastmod && Date.parse(lastmod) >= since)
  return flag === '--all' || changed ? [loc] : []
})

if (!urlList.length) {
  console.log(`${host}: nada nuevo que avisar`)
} else {
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key: KEY, urlList }),
  })
  console.log(`${host}: ${urlList.length} direcciones, respuesta ${response.status}`)
  if (![200, 202].includes(response.status)) throw new Error(await response.text())
}

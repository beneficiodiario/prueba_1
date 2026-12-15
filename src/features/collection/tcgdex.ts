import "server-only";
import { kv } from "@/lib/db";
import { tr } from "@/server/i18n";
import { ProviderError, fetchJson, isRecord, num, str } from "@/server/market/http";

/**
 * Pokémon TCG vía TCGdex (api.tcgdex.net): gratis, sin clave y con precios de Cardmarket en EUR
 * actualizados a diario. Los precios se guardan 12 h en Redis (`tcg:price:<id>`) y se sirve el
 * último conocido si TCGdex no responde.
 */

const API = "https://api.tcgdex.net/v2";
const PROVIDER = "tcgdex";
const ID_RE = /^[A-Za-z0-9._-]{1,40}$/;
const PRICE_TTL_MS = 12 * 60 * 60 * 1000;

export interface TcgSearchResult {
  id: string;
  name: string;
  number: string;
  imageBase: string | null;
}

export interface TcgCard {
  id: string;
  name: string;
  setName: string;
  number: string;
  rarity: string | null;
  imageBase: string | null;
}

/** Precios de Cardmarket en EUR (por unidad). `floor` = precio más bajo a la venta; `avg` = venta media; `trend` = tendencia. */
export interface CardPrice {
  floor: number | null;
  avg: number | null;
  trend: number | null;
  avg30: number | null;
  updatedAt: string | null;
}

export interface CardPrices {
  normal: CardPrice | null;
  holo: CardPrice | null;
  fetchedAt: number;
}

export function isTcgId(id: string): boolean {
  return ID_RE.test(id);
}

/** URL de la imagen en la calidad pedida (TCGdex sirve /low.webp y /high.webp). */
export function cardImage(imageBase: string | null, quality: "low" | "high" = "low"): string | null {
  return imageBase ? `${imageBase}/${quality}.webp` : null;
}

function safeImage(value: unknown): string | null {
  const url = str(value);
  return url && url.startsWith("https://assets.tcgdex.net/") ? url : null;
}

/** Busca por nombre, primero en el idioma de la persona y, si no hay nada, en el otro. */
export async function searchCards(query: string): Promise<TcgSearchResult[]> {
  const q = query.trim().slice(0, 60);
  if (q.length < 2) return [];
  for (const lang of tr(["es", "en"], ["en", "es"])) {
    const url = `${API}/${lang}/cards?name=${encodeURIComponent(q)}&pagination:itemsPerPage=30`;
    const raw = await fetchJson<unknown>(url, { provider: PROVIDER });
    const list = Array.isArray(raw) ? raw : [];
    const results = list.filter(isRecord).flatMap((c) => {
      const id = str(c.id);
      const name = str(c.name);
      return id && name && isTcgId(id) ? [{ id, name, number: str(c.localId) ?? "", imageBase: safeImage(c.image) }] : [];
    });
    // Las que TCGdex tiene escaneadas primero: son las que se reconocen a simple vista (sort es estable).
    if (results.length) return results.sort((a, b) => Number(!a.imageBase) - Number(!b.imageBase));
  }
  return [];
}

async function fetchCardRaw(id: string): Promise<Record<string, unknown>> {
  if (!isTcgId(id)) throw new ProviderError(PROVIDER, 404, "id no válido");
  // El detalle en un idioma a veces no existe (sobre todo en español): se cae al otro.
  const [first, second] = tr(["es", "en"], ["en", "es"]);
  try {
    const card = await fetchJson<unknown>(`${API}/${first}/cards/${encodeURIComponent(id)}`, { provider: PROVIDER, retries: 0 });
    if (isRecord(card)) return card;
  } catch (error) {
    if (!(error instanceof ProviderError) || error.status !== 404) throw error;
  }
  const card = await fetchJson<unknown>(`${API}/${second}/cards/${encodeURIComponent(id)}`, { provider: PROVIDER });
  if (!isRecord(card)) throw new ProviderError(PROVIDER, null, "respuesta inesperada");
  return card;
}

function toCard(raw: Record<string, unknown>, id: string): TcgCard {
  const set = isRecord(raw.set) ? raw.set : {};
  return {
    id,
    name: str(raw.name) ?? id,
    setName: str(set.name) ?? "",
    number: str(raw.localId) ?? "",
    rarity: str(raw.rarity),
    imageBase: safeImage(raw.image),
  };
}

function toPrices(raw: Record<string, unknown>): CardPrices {
  const pricing = isRecord(raw.pricing) ? raw.pricing : {};
  const cm = isRecord(pricing.cardmarket) ? pricing.cardmarket : null;
  const updatedAt = cm ? str(cm.updated) : null;
  const pick = (suffix: string): CardPrice | null => {
    if (!cm) return null;
    const p = { floor: num(cm[`low${suffix}`]), avg: num(cm[`avg${suffix}`]), trend: num(cm[`trend${suffix}`]), avg30: num(cm[`avg30${suffix}`]), updatedAt };
    return p.floor === null && p.avg === null && p.trend === null ? null : p;
  };
  return { normal: pick(""), holo: pick("-holo"), fetchedAt: Date.now() };
}

export async function getCard(id: string): Promise<{ card: TcgCard; prices: CardPrices }> {
  const raw = await fetchCardRaw(id);
  const prices = toPrices(raw);
  await kv.set(`tcg:price:${id}`, prices, { ex: 30 * 24 * 60 * 60 }).catch(() => undefined);
  return { card: toCard(raw, id), prices };
}

/**
 * Precios de varias cartas: una lectura de Redis y, para las caducadas, TCGdex de 4 en 4.
 * Si TCGdex falla se devuelve lo último guardado (o null), nunca un error.
 */
export async function getPrices(ids: string[], now = Date.now()): Promise<Map<string, CardPrices | null>> {
  const unique = [...new Set(ids.filter(isTcgId))];
  const out = new Map<string, CardPrices | null>();
  if (!unique.length) return out;
  const cached = await kv.mget<CardPrices>(unique.map((id) => `tcg:price:${id}`)).catch(() => unique.map(() => null));
  const stale: string[] = [];
  unique.forEach((id, i) => {
    const hit = cached[i];
    out.set(id, hit ?? null);
    if (!hit || now - hit.fetchedAt > PRICE_TTL_MS) stale.push(id);
  });
  // Como mucho 24 refrescos por petición: el resto se actualiza en las siguientes visitas.
  const batch = stale.slice(0, 24);
  for (let i = 0; i < batch.length; i += 4) {
    await Promise.all(
      batch.slice(i, i + 4).map(async (id) => {
        try {
          out.set(id, (await getCard(id)).prices);
        } catch {
          // Se queda el último precio conocido.
        }
      }),
    );
  }
  return out;
}

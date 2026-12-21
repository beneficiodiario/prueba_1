import "server-only";
import { SPONSOR_KEY, kv, userKey } from "@/lib/db";
import { SPONSORS, SPONSOR_START, type SponsorTurn } from "./catalog";

/** Como mucho un anuncio por persona cada hora, sumando todos sus dispositivos. */
export const SPONSOR_INTERVAL_SECONDS = 60 * 60;

/**
 * Lo que toca enseñar ahora, o `null` si ya vio un anuncio en la última hora. Antes de
 * `SPONSOR_START` es el aviso, una sola vez: la marca caduca justo cuando empiezan los anuncios.
 *
 * El turno es una marca `u:<id>:sponsor` que caduca sola: se lleva aquí y no en el navegador para
 * no guardar nada publicitario en el dispositivo. `nx` la reserva en un solo paso, así que dos
 * pestañas abiertas a la vez no enseñan dos anuncios.
 * SPONSOR_SCREEN=off la apaga entera (pruebas de extremo a extremo) y SPONSOR_SCREEN=now se salta la
 * fecha de inicio para verla en local.
 */
export async function claimSponsor(userId: string, now = Date.now(), sponsors = SPONSORS): Promise<SponsorTurn | null> {
  const mode = process.env.SPONSOR_SCREEN;
  if (sponsors.length === 0 || mode === "off") return null;
  const notice = now < SPONSOR_START && mode !== "now";
  const ex = notice ? Math.ceil((SPONSOR_START - now) / 1000) : SPONSOR_INTERVAL_SECONDS;
  const claimed = await kv.set(userKey(userId, SPONSOR_KEY), 1, { nx: true, ex });
  if (!claimed) return null;
  if (notice) return { kind: "notice" };
  return { kind: "ad", sponsor: sponsors[Math.floor(now / (SPONSOR_INTERVAL_SECONDS * 1000)) % sponsors.length] };
}

import "server-only";
import { todayISO } from "@/lib/dates";
import { kv } from "@/lib/db";

/**
 * Clics en los links de interés: una sola tabla con el total de cada enlace y día
 * («2026-12-22:wise» → 3). No guarda quién pulsa. La lee `scripts/contar-usuarios.mjs`.
 */
export const CLICKS_KEY = "links:clicks";

/** Suma un clic de hoy: una orden a Redis. */
export async function countLinkClick(slug: string): Promise<void> {
  await kv.hincrby(CLICKS_KEY, `${todayISO()}:${slug}`, 1);
}

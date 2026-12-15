/**
 * Reglas del hueco "Añade tu link" (puras, sin servidor):
 * - Hueco vacío: ponerlo cuesta 1 €.
 * - Ocupado: cualquiera lo quita pagando lo último que se pagó + 1 € (1, 2, 3 €…).
 * - Protección: 7 € por 30 días; mientras dura, nadie puede quitar el link. Solo la compra quien lo tiene.
 * - Temporada: todo caduca el 31 de diciembre a las 24:00 (hora de Madrid) y el precio vuelve a 1 €.
 */

import { translator, type Lang } from "@/lib/i18n";

export const BASE_PRICE_CENTS = 100;
export const STEP_CENTS = 100;
export const PROTECTION_CENTS = 700;
export const PROTECTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface SlotHolder {
  userId: string;
  title: string;
  description: string;
  url: string;
  since: number;
}

export interface SlotState {
  /** Año de la temporada en la que se compró (se reinicia al acabar el año). */
  season: number;
  holder: SlotHolder | null;
  /** Lo que pagó quien lo tiene ahora. */
  priceCents: number;
  protectedUntil: number | null;
  /** Veces que ha cambiado de manos esta temporada. */
  takeovers: number;
}

/** Año de la temporada para un instante (calendario de Madrid). */
export function seasonOf(now: number): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric" }).format(now));
}

/**
 * Fin de la temporada: 1 de enero del año siguiente a las 00:00 de Madrid (en diciembre, UTC+1),
 * es decir, el final del 31 de diciembre.
 */
export function seasonEnd(season: number): number {
  return Date.UTC(season, 11, 31, 23, 0, 0);
}

/** Estado vigente: si es de una temporada anterior, el hueco está vacío. */
export function currentSlot(stored: SlotState | null, now: number): SlotState {
  const season = seasonOf(now);
  if (!stored || stored.season !== season) return { season, holder: null, priceCents: 0, protectedUntil: null, takeovers: 0 };
  return stored;
}

export function isProtected(slot: SlotState, now: number): boolean {
  return slot.holder !== null && slot.protectedUntil !== null && slot.protectedUntil > now;
}

/** Precio para quedarse con el hueco ahora mismo. */
export function takePrice(slot: SlotState): number {
  return slot.holder ? slot.priceCents + STEP_CENTS : BASE_PRICE_CENTS;
}

export type PurchaseKind = "take" | "protect";

export interface PurchaseCheck {
  ok: boolean;
  reason?: string;
  amountCents: number;
}

/** ¿Puede `userId` hacer esta compra con el estado actual? Devuelve el importe a cobrar. */
export function checkPurchase(slot: SlotState, kind: PurchaseKind, userId: string, now: number, lang: Lang = "es"): PurchaseCheck {
  const t = translator(lang);
  if (kind === "take") {
    if (isProtected(slot, now) && slot.holder?.userId !== userId) {
      return { ok: false, reason: t(
        "El link actual está protegido. Podrás quitarlo cuando acabe la protección.",
        "The current link is protected. You’ll be able to replace it when its protection ends.",
      ), amountCents: 0 };
    }
    return { ok: true, amountCents: takePrice(slot) };
  }
  if (!slot.holder || slot.holder.userId !== userId) {
    return { ok: false, reason: t(
      "Solo puede proteger el link quien lo tiene puesto.",
      "Only the person who owns the current link can protect it.",
    ), amountCents: 0 };
  }
  if (protectionEnd(slot, now) <= (slot.protectedUntil ?? 0)) {
    return { ok: false, reason: t(
      "Tu protección ya llega hasta el final de la temporada.",
      "Your protection already runs until the end of the season.",
    ), amountCents: 0 };
  }
  return { ok: true, amountCents: PROTECTION_CENTS };
}

/** Hasta cuándo quedaría protegido si se compra ahora (se suma a la que quede, sin pasar del 31 de diciembre). */
export function protectionEnd(slot: SlotState, now: number): number {
  const from = Math.max(now, slot.protectedUntil ?? 0);
  return Math.min(from + PROTECTION_MS, seasonEnd(slot.season));
}

/** Aplica una compra ya cobrada. Lanza si ya no es válida (hay que devolver el dinero). */
export function applyPurchase(
  slot: SlotState,
  purchase: { kind: PurchaseKind; userId: string; amountCents: number; title?: string; description?: string; url?: string },
  now: number,
  lang: Lang = "es",
): SlotState {
  const t = translator(lang);
  const check = checkPurchase(slot, purchase.kind, purchase.userId, now, lang);
  if (!check.ok) throw new SlotConflictError(check.reason ?? t("La compra ya no es válida.", "This purchase is no longer valid."));
  if (purchase.amountCents < check.amountCents) throw new SlotConflictError(t("Alguien ha pujado antes: el precio ha subido.", "Someone got there first: the price has gone up."));
  if (purchase.kind === "protect") return { ...slot, protectedUntil: protectionEnd(slot, now) };
  if (!purchase.title || !purchase.url) throw new SlotConflictError(t("Faltan los datos del link.", "The link details are missing."));
  const sameOwner = slot.holder?.userId === purchase.userId;
  return {
    season: slot.season,
    holder: { userId: purchase.userId, title: purchase.title, description: purchase.description ?? "", url: purchase.url, since: now },
    priceCents: purchase.amountCents,
    // Quien sube su propio precio conserva su protección; quien lo arrebata empieza sin ella.
    protectedUntil: sameOwner ? slot.protectedUntil : null,
    takeovers: slot.takeovers + (slot.holder && !sameOwner ? 1 : 0),
  };
}

export class SlotConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SlotConflictError";
  }
}

/** Valida el enlace que se anuncia: https, host con nombre, sin usuario ni contraseña. Devuelve la URL normalizada o null. */
export function normalizeLinkUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname;
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[") || host.endsWith(".local") || host === "localhost") return null;
  const out = url.toString();
  return out.length <= 300 ? out : null;
}

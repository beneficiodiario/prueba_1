/**
 * Reglas del hueco "Comparte tus links" (puras, sin servidor). Es un único hueco:
 * - Libre: ponerlo cuesta 1 €.
 * - Ocupado: se lo queda quien puje al menos 1 € más que la puja actual. Se puede pujar por encima.
 * - Protección: 4,99 € por un mes natural completo; mientras dura, nadie puede quitar el link. Solo la compra quien lo tiene.
 * - Temporada: todo se borra el 31 de diciembre al acabar las 23:59 (hora de Madrid) y vuelve a costar 1 €.
 *   Los links de BeneficioDiario (`catalog.ts`) no pasan por aquí: no se reinician nunca.
 */

import { translator, type Lang } from "@/lib/i18n";

export const BASE_PRICE_CENTS = 100;
export const STEP_CENTS = 100;
/** Lo máximo que se admite por encima de la puja mínima: frena un cero de más al teclear. */
export const MAX_OVERBID_CENTS = 10_000;
export const PROTECTION_CENTS = 499;

/** Ancla de la sección de pujas en la página de links. */
export const SHARE_ANCHOR = "comparte";

const TIME_ZONE = "Europe/Madrid";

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
  /** A quién se lo quitó el titular actual, para avisarle y que pueda recuperarlo sin reescribirlo. */
  previous: SlotHolder | null;
  /** Lo que pagó quien lo tiene ahora. */
  priceCents: number;
  /** Primer instante en el que ya no está protegido. */
  protectedUntil: number | null;
  /** Veces que ha cambiado de manos esta temporada. */
  takeovers: number;
}

const partsFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" });

function madridParts(instant: number): { year: number; month: number; day: number; hour: number } {
  const parts = partsFmt.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour") };
}

/** Medianoche (Madrid) del día 1. `month` va de 1 a 12; 13 es enero del año siguiente. */
export function monthStart(year: number, month: number): number {
  const utc = Date.UTC(year, month - 1, 1);
  // A las 00:00 UTC en Madrid es la 1 o las 2 del mismo día: esa hora es justo la diferencia.
  return utc - madridParts(utc).hour * 60 * 60 * 1000;
}

/** Día 1 del mes siguiente a un instante. */
export function nextMonthStart(now: number): number {
  const { year, month } = madridParts(now);
  return monthStart(year, month + 1);
}

/** Año de la temporada para un instante (calendario de Madrid). */
export function seasonOf(now: number): number {
  return madridParts(now).year;
}

/** Fin de la temporada: cuando acaba el minuto 23:59 del 31 de diciembre en Madrid. */
export function seasonEnd(season: number): number {
  return monthStart(season + 1, 1);
}

/** Estado vigente: si es de una temporada anterior, el hueco está vacío. */
export function currentSlot(stored: SlotState | null, now: number): SlotState {
  const season = seasonOf(now);
  if (!stored || stored.season !== season) return { season, holder: null, previous: null, priceCents: 0, protectedUntil: null, takeovers: 0 };
  return stored;
}

export function isProtected(slot: SlotState, now: number): boolean {
  return slot.holder !== null && slot.protectedUntil !== null && slot.protectedUntil > now;
}

/** Puja mínima para quedarse con el hueco ahora mismo. */
export function minBid(slot: SlotState): number {
  return slot.holder ? slot.priceCents + STEP_CENTS : BASE_PRICE_CENTS;
}

export type PurchaseKind = "take" | "protect";

export interface PurchaseCheck {
  ok: boolean;
  reason?: string;
  /** En una puja, el mínimo; en la protección, su precio. */
  amountCents: number;
}

/** ¿Puede `userId` hacer esta compra con el estado actual? */
export function checkPurchase(slot: SlotState, kind: PurchaseKind, userId: string, now: number, lang: Lang = "es"): PurchaseCheck {
  const t = translator(lang);
  if (kind === "take") {
    if (isProtected(slot, now) && slot.holder?.userId !== userId) {
      return { ok: false, reason: t(
        "El link actual está protegido. Podrás quitarlo cuando acabe la protección.",
        "The current link is protected. You’ll be able to replace it when its protection ends.",
      ), amountCents: 0 };
    }
    return { ok: true, amountCents: minBid(slot) };
  }
  if (!slot.holder || slot.holder.userId !== userId) {
    return { ok: false, reason: t(
      "Solo puede proteger el link quien lo tiene puesto.",
      "Only the person who owns the current link can protect it.",
    ), amountCents: 0 };
  }
  if (protectionEnd(slot, now) === null) {
    return { ok: false, reason: t(
      "Ya no cabe un mes completo de protección antes del reinicio del 31 de diciembre.",
      "There isn’t a full month of protection left before the reset on 31 December.",
    ), amountCents: 0 };
  }
  return { ok: true, amountCents: PROTECTION_CENTS };
}

/**
 * Hasta cuándo quedaría protegido si se compra ahora: un mes natural completo, del día 1 al último.
 * Si se compra a mitad de mes cubre también lo que quede de ese mes, para que no haya días al
 * descubierto; si ya hay protección, el mes nuevo va detrás.
 * `null` si ese mes completo no cabe antes del reinicio: no se vende lo que no se puede dar.
 */
export function protectionEnd(slot: SlotState, now: number): number | null {
  const { year, month, day } = madridParts(Math.max(now, slot.protectedUntil ?? 0));
  const fullMonth = day === 1 ? month : month + 1;
  const end = monthStart(year, fullMonth + 1);
  return end <= seasonEnd(slot.season) ? end : null;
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
  // La protección se cobra al precio que fijó el servidor al empezar la compra (con Investor es menor).
  if (purchase.kind === "take" && purchase.amountCents < check.amountCents) throw new SlotConflictError(t("Alguien ha pujado antes que tú y tu puja ya no es suficiente.", "Someone bid before you and your bid is no longer enough."));
  if (purchase.kind === "protect") return { ...slot, protectedUntil: protectionEnd(slot, now) };
  if (!purchase.title || !purchase.url) throw new SlotConflictError(t("Faltan los datos del link.", "The link details are missing."));
  const sameOwner = slot.holder?.userId === purchase.userId;
  return {
    season: slot.season,
    previous: sameOwner ? slot.previous : slot.holder,
    holder: { userId: purchase.userId, title: purchase.title, description: purchase.description ?? "", url: purchase.url, since: now },
    priceCents: purchase.amountCents,
    // Quien sube su propia puja conserva su protección; quien lo arrebata empieza sin ella.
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

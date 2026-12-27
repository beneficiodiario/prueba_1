import "server-only";
import { z } from "zod";
import { dateInTimeZone } from "@/lib/dates";
import { kv, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { CaptureDevice, CapturedPayment } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { unauthorized } from "./devices";
import { MAX_PENDING_PAYMENTS, RESOLVED_DAYS } from "./limits";
import { cleanMerchant, compatibleMerchants, readAmount } from "./parse";

/**
 * Deja en la bandeja un pago que manda un móvil. Nunca crea un movimiento: eso lo decide la persona.
 *
 * El mismo pago puede avisarse más de una vez, y solo entra una:
 *  - un reintento del móvil lleva el mismo `id`;
 *  - dos avisos del mismo importe y comercio con menos de `SAME_PAYMENT_MS` de diferencia son el mismo
 *    pago. Si en realidad fueron dos compras iguales seguidas, la bandeja dice cuántos avisos llegaron.
 *    Con el primero ya confirmado o descartado eso no lo vería nadie: entra como otro pago.
 */

const DAY_MS = 86_400_000;
const SAME_PAYMENT_MS = 2 * 60_000;
/** Un móvil sin conexión puede tardar en mandarlo; más atrás, o en el futuro, el reloj está mal. */
const MAX_AGE_MS = 31 * DAY_MS;
const MAX_AHEAD_MS = DAY_MS;
/** De sobra para reintentos y avisos repetidos. */
const MAX_NOTICE_IDS = 10;

const text = z.string().max(500).nullish();
const noticeSchema = z
  .strictObject({
    amount: z.union([z.string().max(60), z.number()]),
    /** Pago con la cartera del móvil. */
    merchant: text,
    /** Gasto dictado: en qué se ha gastado. Su sola presencia dice que es de voz. */
    concept: text,
    /** Fecha y hora con huso («2026-12-27T10:22:05+01:00»). Sin ella, es ahora. */
    at: z.iso.datetime({ offset: true }).max(40).optional(),
    id: z.string().regex(/^[\w-]{1,64}$/).optional(),
  })
  .refine((notice) => notice.concept === undefined || notice.merchant === undefined);

const clockIn = (instant: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant);

/** Cuándo fue: la fecha y la hora son las del reloj de quien pagó, no las del servidor. */
function momentOf(at: string | undefined, timeZone: string, now: number): Pick<CapturedPayment, "date" | "time" | "paidAt"> {
  if (!at) {
    const instant = new Date(now);
    return { date: dateInTimeZone(instant, timeZone), time: clockIn(instant, timeZone), paidAt: now };
  }
  const paidAt = Date.parse(at);
  if (paidAt < now - MAX_AGE_MS || paidAt > now + MAX_AHEAD_MS) {
    const message = tr("La fecha del pago no es válida.", "The payment date isn't valid.");
    throw new ApiError(422, message, { at: message });
  }
  return { date: at.slice(0, 10), time: at.slice(11, 16), paidAt };
}

/** Los pagos resueltos hace tiempo: ya no hace falta reconocer sus avisos. */
export const expiredOps = (userId: string, rows: readonly CapturedPayment[], now: number): KVOp[] =>
  rows.filter((row) => row.status !== "pending" && row.updatedAt < now - RESOLVED_DAYS * DAY_MS).map((row) => tables.capturedPayments.deleteOp(userId, row.id));

/** ¿Pueden ser dos avisos del mismo pago? */
export const looksLikeSame = (a: Pick<CapturedPayment, "amountCents" | "currency" | "merchant" | "paidAt">, b: typeof a): boolean =>
  a.amountCents === b.amountCents && a.currency === b.currency && Math.abs(a.paidAt - b.paidAt) <= SAME_PAYMENT_MS && compatibleMerchants(a.merchant, b.merchant);

export async function receivePayment({ id: deviceId, userId }: CaptureDevice, body: unknown, now: number = Date.now()): Promise<void> {
  const notice = parseOrThrow(noticeSchema, body);
  const { baseCurrency } = await getUserSettings(userId);
  const amount = readAmount(notice.amount, baseCurrency);
  if (!amount) {
    const message = tr("No es el importe de un gasto.", "That isn't the amount of an expense.");
    throw new ApiError(422, message, { amount: message });
  }
  const merchant = cleanMerchant(notice.merchant ?? notice.concept);

  await withUserLock(userId, "herramientas", async () => {
    // El móvil se mira otra vez: puede haberse retirado mientras se esperaba el cerrojo.
    const [device, rows] = await Promise.all([tables.captureDevices.get(userId, deviceId), tables.capturedPayments.all(userId)]);
    if (!device) throw unauthorized();
    const moment = momentOf(notice.at, device.timeZone, now);
    const save = (payment?: CapturedPayment) =>
      kv.atomic([
        ...expiredOps(userId, rows, now),
        ...(payment ? [tables.capturedPayments.putOp(userId, payment)] : []),
        tables.captureDevices.putOp(userId, { ...device, lastUsedAt: now }),
      ]);

    if (notice.id && rows.some((row) => row.deviceId === deviceId && row.noticeIds.includes(notice.id!))) return save();

    const noticeIds = notice.id ? [notice.id] : [];
    const same = rows.find((row) => row.status === "pending" && looksLikeSame(row, { ...amount, merchant, paidAt: moment.paidAt }));
    if (same) {
      return save({ ...same, merchant: same.merchant ?? merchant, noticeIds: [...same.noticeIds, ...noticeIds].slice(-MAX_NOTICE_IDS), notices: same.notices + 1 });
    }

    if (rows.filter((row) => row.status === "pending").length >= MAX_PENDING_PAYMENTS) {
      throw new ApiError(429, tr("Hay demasiados pagos por confirmar. Revisa la bandeja.", "There are too many payments to confirm. Check your inbox."));
    }
    return save({
      ...amount,
      ...moment,
      id: newId(),
      userId,
      deviceId,
      source: notice.concept === undefined ? "card" : "voice",
      status: "pending",
      merchant,
      noticeIds,
      notices: 1,
      createdAt: now,
      updatedAt: now,
    });
  });
}

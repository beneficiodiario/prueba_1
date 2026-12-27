import "server-only";
import type { PushMessage } from "@/features/notifications/messages";
import { readRecurringState, todayOf } from "@/features/recurring/state";
import type { Transaction } from "@/lib/db/schema";
import { addDays, daysBetween, monthKey, todayISO, type ISODate } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { monthReviewHref } from "./links";
import { lastFinishedMonth } from "./months";
import { monthName } from "./text";

/**
 * Aviso de que ya se puede repasar el mes que acaba de terminar. Sale en la revisión diaria: el día 1 o, si
 * esa ejecución falló, hasta el 3. Se ve con la pantalla bloqueada, así que no lleva importes.
 */

const LAST_DAY = 3;

export function monthReviewMessage(month: string, lang: Lang): PushMessage {
  const t = translator(lang);
  const name = monthName(month, LOCALES[lang]);
  return {
    title: t(`Ya puedes repasar ${name}`, `${name} is ready to review`),
    body: t("Mira qué ha cambiado y qué ha quedado por revisar.", "See what changed and what’s left to check."),
    url: monthReviewHref(month),
    tag: "summary",
  };
}

export interface MonthNotice {
  /** Mes que queda anotado, se avise o no: de cada uno se avisa como mucho una vez. */
  month: string;
  /** null si no hubo movimientos. */
  message: ((lang: Lang) => PushMessage) | null;
}

/** Lo que toca hoy, o null si no toca nada. `today`: el día de la revisión en la app. `lastMonth`: el último mes anotado. */
export async function monthReviewNotice(userId: string, today: ISODate, lastMonth: string | undefined, transactions: readonly Transaction[]): Promise<MonthNotice | null> {
  const month = lastFinishedMonth(today);
  if (Number(today.slice(8)) > LAST_DAY || lastMonth === month) return null;
  // Para quien vive más al oeste el mes puede no haber terminado todavía: se le avisa al día siguiente.
  const personToday = addDays(today, daysBetween(todayISO(), todayOf(await readRecurringState(userId))));
  if (monthKey(personToday) < monthKey(today)) return null;
  const moved = transactions.some((tx) => monthKey(tx.date) === month);
  return { month, message: moved ? (lang) => monthReviewMessage(month, lang) : null };
}

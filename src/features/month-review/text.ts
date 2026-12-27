import { formatDate, parseISODate, type ISODate } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { formatMoney, formatPercent } from "@/lib/money";
import type { CategoryChange, Reason } from "./changes";
import { changeRatio } from "./months";

/** Frases del cierre. Dicen lo que ha pasado, sin juzgarlo ni aconsejar. */

export type Texts = Pick<I18n, "t" | "locale">;

/** "2026-11" → "noviembre". */
export const monthName = (month: string, locale: string): string => new Intl.DateTimeFormat(locale, { month: "long" }).format(parseISODate(`${month}-01`));

export const shortDate = (date: ISODate, locale: string): string => formatDate(date, "day-month", locale);

/** "120,00 € más que en octubre (+6 %)". `than`: con qué se compara, ya en su idioma. */
export function difference(now: number, before: number, currency: string, than: string, { t, locale }: Texts, withRatio = true): string {
  const delta = now - before;
  if (delta === 0) return t(`Lo mismo que ${than}`, `Same as ${than}`);
  const amount = formatMoney(Math.abs(delta), currency, { locale });
  const ratio = withRatio ? changeRatio(now, before) : null;
  // Un cambio de unos céntimos saldría como «0 %».
  const percent = ratio !== null && Math.abs(ratio) >= 0.005 ? ` (${formatPercent(ratio, { locale, digits: 0 })})` : "";
  return `${delta > 0 ? t(`${amount} más que ${than}`, `${amount} more than ${than}`) : t(`${amount} menos que ${than}`, `${amount} less than ${than}`)}${percent}`;
}

const times = (count: number, { t }: Texts): string => t(`en ${count} veces`, `in ${count} payments`);

/** Qué gasto explica el cambio: "Taller · 420,00 € el 12 nov". `month` y `previous`: nombres de los dos meses. */
export function reasonText(reason: Reason, currency: string, { month, previous }: { month: string; previous: string }, i18n: Texts): string {
  const { t, locale } = i18n;
  const { nowCents, beforeCents, nowCount, beforeCount, date } = reason;
  const amount = (cents: number) => formatMoney(cents, currency, { locale });
  const when = (count: number) => (date ? t(`el ${shortDate(date, locale)}`, `on ${shortDate(date, locale)}`) : times(count, i18n));
  if (beforeCount === 0) return `${amount(nowCents)} ${when(nowCount)}`;
  if (nowCount === 0) return t(`${amount(beforeCents)} ${when(beforeCount)}; en ${month}, nada`, `${amount(beforeCents)} ${when(beforeCount)}; nothing in ${month}`);
  return t(`${amount(nowCents)}, en ${previous} ${amount(beforeCents)}`, `${amount(nowCents)}, ${amount(beforeCents)} in ${previous}`);
}

/** Cuando ningún gasto suelto lo explica: cuántos movimientos hay de más o de menos. */
export function countText({ nowCount, beforeCount, deltaCents }: CategoryChange, previous: string, { t }: Texts): string {
  const total = t(`${nowCount} ${nowCount === 1 ? "movimiento" : "movimientos"}`, `${nowCount} ${nowCount === 1 ? "transaction" : "transactions"}`);
  const extra = nowCount - beforeCount;
  if (extra > 0) return t(`${total}, ${extra} más que en ${previous}`, `${total}, ${extra} more than in ${previous}`);
  if (extra < 0) return t(`${total}, ${-extra} menos que en ${previous}`, `${total}, ${-extra} fewer than in ${previous}`);
  return deltaCents > 0
    ? t(`${total}, los mismos que en ${previous} pero de más importe`, `${total}, as many as in ${previous} but for larger amounts`)
    : t(`${total}, los mismos que en ${previous} pero de menos importe`, `${total}, as many as in ${previous} but for smaller amounts`);
}

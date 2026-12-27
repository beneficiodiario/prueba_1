import { buildSampleBook, type SampleBook } from "@/features/onboarding/sample-book";
import type { SplitExpense, Transaction } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import { i18nFor, type I18n, type Lang } from "@/lib/i18n";

/** Lo que la persona ve y cambia en la demo. Vive en la memoria de la página: al recargar vuelve al principio. */
export interface DemoState extends SampleBook {
  /** Propuestas de recurrentes que ha descartado. */
  dismissed: readonly string[];
}

export interface DemoContext extends I18n {
  today: ISODate;
  now: number;
  newId(): string;
}

/** Lo que sale mal al hacer algo, con el mismo texto que daría la aplicación. */
export class DemoError extends Error {
  constructor(
    message: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

/** Lo que hace una acción: el estado que deja y lo que devuelve. No toca el que recibe. */
export type Handler<Args extends unknown[], T> = (state: DemoState, ctx: DemoContext, ...args: Args) => readonly [state: DemoState, data: T];

export const initialState = (today: ISODate, lang: Lang): DemoState => ({ ...buildSampleBook(today, lang), dismissed: [] });

export const contextFor = (today: ISODate, lang: Lang): DemoContext => ({ ...i18nFor(lang), today, now: Date.now(), newId: () => crypto.randomUUID() });

type Row = { id: string };

/** La fila guardada, en su sitio si ya estaba. */
export const put = <T extends Row>(rows: readonly T[], row: T): T[] => (rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row]);

export const without = <T extends Row>(rows: readonly T[], id: string): T[] => rows.filter((r) => r.id !== id);

/** Los repartos, sin los enlaces a movimientos que se han borrado en Movimientos. */
export function liveSplits(splits: readonly SplitExpense[], transactions: readonly Transaction[]): SplitExpense[] {
  const alive = new Set(transactions.map((tx) => tx.id));
  const keep = (id: string | null | undefined) => (id && alive.has(id) ? id : null);
  return splits.map((split) => ({
    ...split,
    expenseTxId: keep(split.expenseTxId),
    participants: split.participants.map((p) => ({ ...p, paymentTxId: keep(p.paymentTxId) })),
  }));
}

/** Textos distintos entre las dos versiones de los datos, por su valor en la primera. */
function collectTexts(from: unknown, to: unknown, texts: Map<string, string>): void {
  if (typeof from === "string" && typeof to === "string") {
    if (from !== to) texts.set(from, to);
  } else if (typeof from === "object" && from && typeof to === "object" && to) {
    for (const key of Object.keys(from)) collectTexts(from[key as keyof typeof from], to[key as keyof typeof to], texts);
  }
}

function replaceTexts<T>(value: T, texts: ReadonlyMap<string, string>): T {
  if (typeof value === "string") return (texts.get(value) ?? value) as T;
  if (Array.isArray(value)) return value.map((item) => replaceTexts(item, texts)) as T;
  if (typeof value === "object" && value) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceTexts(item, texts)])) as T;
  return value;
}

/** Pasa al otro idioma los textos inventados. Lo que ha escrito la persona se queda como está. */
export function translateState(state: DemoState, today: ISODate, from: Lang, to: Lang): DemoState {
  const texts = new Map<string, string>();
  collectTexts(buildSampleBook(today, from), buildSampleBook(today, to), texts);
  return replaceTexts(state, texts);
}

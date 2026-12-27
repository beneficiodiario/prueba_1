import { NO_TAG } from "@/features/rules/types";
import type { Category, CategoryKind } from "@/lib/categories";
import type { ISODate } from "@/lib/dates";
import type { Transaction } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { resolvePeriod, type ResolvedPeriod } from "./period";

/** Los filtros de Movimientos, tal como van en la URL. La pantalla y su exportación los leen aquí y ven lo mismo. Módulo puro. */

/** Valor de `?cuenta=` para ver solo los movimientos sin cuenta. */
export const NO_ACCOUNT = "ninguna";

export type KindFilter = "todos" | "gastos" | "ingresos";

/** Lo pedido en la URL, sin comprobar aún que la categoría, la cuenta y la etiqueta existan. */
export interface MovementsParams {
  period: ResolvedPeriod;
  kindFilter: KindFilter;
  kind?: CategoryKind;
  rawCategory: string | null;
  rawAccount: string | null;
  rawTag: string | null;
  q: string;
}

export function readMovementsParams(param: (name: string) => string | null | undefined, today: ISODate, lang: Lang): MovementsParams {
  const tipo = param("tipo");
  const kindFilter: KindFilter = tipo === "gastos" || tipo === "ingresos" ? tipo : "todos";
  return {
    period: resolvePeriod({ periodo: param("periodo"), mes: param("mes") }, today, lang),
    kindFilter,
    kind: kindFilter === "gastos" ? "expense" : kindFilter === "ingresos" ? "income" : undefined,
    rawCategory: param("categoria") ?? null,
    rawAccount: param("cuenta") ?? null,
    rawTag: param("etiqueta") ?? null,
    q: (param("q") ?? "").trim().slice(0, 80),
  };
}

/** Los mismos filtros, ya comprobados, otra vez como parámetros de URL. */
export function movementsParams(
  { kind, categoryId, accountId, tagId, q }: { kind: KindFilter; categoryId: string | null; accountId: string | null; tagId: string | null; q: string },
  { isMonth, month, slug }: Pick<ResolvedPeriod, "isMonth" | "month" | "slug">,
): Record<string, string> {
  const params = {
    ...(isMonth || !slug ? { mes: month } : { periodo: slug }),
    tipo: kind === "todos" ? null : kind,
    categoria: categoryId,
    cuenta: accountId,
    etiqueta: tagId,
    q,
  };
  return Object.fromEntries(Object.entries(params).flatMap(([name, value]) => (value ? [[name, value]] : [])));
}

type WithId = { id: string };

/** Un id, `NO_ACCOUNT` o null si no se pide ninguna o la que se pide ya no existe. */
export const accountFilterOf = (raw: string | null | undefined, accounts: readonly WithId[]): string | null =>
  raw && (raw === NO_ACCOUNT || accounts.some((a) => a.id === raw)) ? raw : null;

/** Un id, `NO_TAG` o null. */
export const tagFilterOf = (raw: string | null | undefined, tags: readonly WithId[]): string | null =>
  raw && (raw === NO_TAG || tags.some((t) => t.id === raw)) ? raw : null;

/** La categoría pedida, si existe y encaja con el tipo. */
export const categoryFilterOf = (raw: string | null, kind: CategoryKind | undefined, categories: readonly Category[]): Category | undefined =>
  raw ? categories.find((c) => c.id === raw && (!kind || c.kind === kind)) : undefined;

export const inAccount = (rows: readonly Transaction[], accountFilter: string | null): readonly Transaction[] =>
  accountFilter ? rows.filter((t) => (t.accountId ?? NO_ACCOUNT) === accountFilter) : rows;

export const withTag = (rows: readonly Transaction[], tagFilter: string | null): readonly Transaction[] =>
  tagFilter ? rows.filter((t) => (tagFilter === NO_TAG ? !t.tagIds?.length : t.tagIds?.includes(tagFilter))) : rows;

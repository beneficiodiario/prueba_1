import "server-only";
import { z } from "zod";
import { listAccounts } from "@/features/accounts/service";
import { assertCategoryForUser } from "@/features/transactions/service";
import { mergeUserCategories } from "@/features/transactions/queries";
import { DEFAULT_CATEGORIES, FALLBACK_CATEGORY, isDefaultCategoryId, type Category } from "@/lib/categories";
import { LAST_RULE_RUN_KEY, kv, newId, tables, userKey, withUserLock } from "@/lib/db";
import type { MoneyAccount, RuleRun, RuleRunChange, Tag, Transaction, TransactionKind, TransactionRule } from "@/lib/db/schema";
import { i18nFor } from "@/lib/i18n";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { MOVEMENTS_LOCK_SCOPE, loadTransactions, sortTransactions } from "@/server/transactions";
import { byPriority, changesByRule, createRuleEngine, ruleText, type RuleChanges } from "../apply";
import { ruleTitle } from "../describe";
import { MAX_CONDITIONS, MAX_RULES, MAX_TAGS_PER_TRANSACTION } from "../limits";
import { hasActions } from "../references";
import type { RulePreview } from "../types";
import { assertTagsForUser } from "./labels";
import { chunksOf, sortTags, withTags, writeTransactions } from "./tags";

/**
 * Reglas de una persona y su aplicación a los movimientos que ya tiene. Cada función recibe el
 * `userId` de la sesión y solo toca sus claves: una categoría, una cuenta o una etiqueta de otra
 * persona no existe para ella. Lo que se escribe va con el cerrojo de movimientos, el mismo con el
 * que se borran categorías, cuentas y etiquetas.
 */

const idSchema = z.string().trim().min(1, { error: () => tr("Falta el identificador.", "The identifier is missing.") }).max(64);
const amountSchema = z.number().int().min(0, { error: () => tr("El importe no es válido.", "That amount isn't valid.") }).max(1_000_000_000_00).nullable();

const textCondition = (field: "merchant" | "note") =>
  z.object({
    field: z.literal(field),
    operator: z.enum(["contains", "equals", "startsWith"]),
    value: z
      .string()
      .trim()
      .max(120, { error: () => tr("Máximo 120 caracteres.", "120 characters maximum.") })
      .refine((v) => ruleText(v).length > 0, { error: () => tr("Escribe al menos una letra o un número.", "Enter at least one letter or number.") }),
  });

const conditionSchema = z.discriminatedUnion("field", [
  textCondition("merchant"),
  textCondition("note"),
  z
    .object({ field: z.literal("amount"), minCents: amountSchema, maxCents: amountSchema, currency: z.string().regex(/^[A-Z]{3}$/) })
    .refine((c) => c.minCents !== null || c.maxCents !== null, { error: () => tr("Pon un mínimo, un máximo o los dos.", "Enter a minimum, a maximum or both.") })
    .refine((c) => c.minCents === null || c.maxCents === null || c.minCents <= c.maxCents, {
      error: () => tr("El mínimo no puede ser mayor que el máximo.", "The minimum can't be more than the maximum."),
    }),
  z.object({ field: z.literal("kind"), value: z.enum(["expense", "income"]) }),
  z.object({ field: z.literal("account"), value: z.string().trim().min(1, { error: () => tr("Elige una cuenta.", "Choose an account.") }).max(64) }),
  z.object({ field: z.literal("paymentMethod"), value: z.enum(["card", "cash", "transfer", "bizum", "direct_debit", "other"]) }),
]);

const ruleSchema = z.object({
  name: z.string().trim().max(60, { error: () => tr("Máximo 60 caracteres.", "60 characters maximum.") }).default(""),
  match: z.enum(["all", "any"]),
  conditions: z
    .array(conditionSchema)
    .min(1, { error: () => tr("Añade al menos una condición.", "Add at least one condition.") })
    .max(MAX_CONDITIONS, { error: () => tr(`Hasta ${MAX_CONDITIONS} condiciones por regla.`, `Up to ${MAX_CONDITIONS} conditions per rule.`) }),
  actions: z
    .object({
      categoryId: z.string().trim().min(1).max(64).nullable(),
      tagIds: z.array(idSchema).max(MAX_TAGS_PER_TRANSACTION, { error: () => tr(`Hasta ${MAX_TAGS_PER_TRANSACTION} etiquetas.`, `Up to ${MAX_TAGS_PER_TRANSACTION} tags.`) }),
      merchant: z.string().trim().max(120, { error: () => tr("Máximo 120 caracteres.", "120 characters maximum.") }).nullable(),
    })
    .refine((a) => a.categoryId || a.tagIds.length > 0 || a.merchant, {
      error: () => tr("Di qué hace la regla: una categoría, una etiqueta o un nombre.", "Say what the rule does: a category, a tag or a name."),
    }),
});

export type RuleInput = z.input<typeof ruleSchema>;

const ruleGone = () => new ApiError(404, tr("Esa regla ya no existe.", "That rule no longer exists."));

export async function listRules(userId: string): Promise<TransactionRule[]> {
  return byPriority(await tables.rules.all(userId));
}

/** De qué tipo es la categoría, comprobando que existe y es suya. */
async function categoryKindOf(userId: string, categoryId: string): Promise<TransactionKind> {
  const kind = (DEFAULT_CATEGORIES.find((c) => c.id === categoryId) ?? (await tables.categories.get(userId, categoryId)))?.kind ?? "expense";
  await assertCategoryForUser(userId, categoryId, kind);
  return kind;
}

async function assertAccounts(userId: string, conditions: TransactionRule["conditions"]): Promise<void> {
  const accounts = new Set((conditions.some((c) => c.field === "account") ? await tables.accounts.all(userId) : []).map((a) => a.id));
  const index = conditions.findIndex((c) => c.field === "account" && !accounts.has(c.value));
  if (index === -1) return;
  const message = tr("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one.");
  throw new ApiError(400, message, { [`conditions.${index}.value`]: message });
}

/** Crea (sin `id`) o cambia una regla. Las nuevas van las primeras: manda lo último que has pedido. */
export async function saveRuleForUser(userId: string, id: string | null, input: unknown): Promise<TransactionRule> {
  const { name, match, conditions, actions } = parseOrThrow(ruleSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const rules = await tables.rules.all(userId);
    const existing = id ? rules.find((rule) => rule.id === id) : undefined;
    if (id && !existing) throw ruleGone();
    if (!id && rules.length >= MAX_RULES) throw new ApiError(409, tr(`Puedes tener hasta ${MAX_RULES} reglas.`, `You can have up to ${MAX_RULES} rules.`));
    const tagIds = [...new Set(actions.tagIds)];
    const [categoryKind] = await Promise.all([
      actions.categoryId ? categoryKindOf(userId, actions.categoryId) : null,
      assertTagsForUser(userId, tagIds),
      assertAccounts(userId, conditions),
    ]);
    const now = Date.now();
    const rule: TransactionRule = {
      ...(existing ?? {
        id: newId(),
        userId,
        enabled: true,
        position: Math.min(0, ...rules.map((r) => r.position)) - 1,
        createdAt: now,
      }),
      name,
      match,
      conditions,
      actions: { categoryId: actions.categoryId, categoryKind, tagIds, merchant: actions.merchant || null },
      updatedAt: now,
    };
    await tables.rules.put(userId, rule);
    return rule;
  });
}

export async function setRuleEnabledForUser(userId: string, id: string, enabled: unknown): Promise<TransactionRule> {
  const on = parseOrThrow(z.boolean(), enabled);
  return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const rule = await tables.rules.get(userId, id);
    if (!rule) throw ruleGone();
    if (on && !hasActions(rule.actions)) {
      throw new ApiError(400, tr("Lo que ponía esta regla ya no existe. Edítala antes de activarla.", "What this rule used to set no longer exists. Edit it before turning it on."));
    }
    const next: TransactionRule = { ...rule, enabled: on, updatedAt: Date.now() };
    await tables.rules.put(userId, next);
    return next;
  });
}

/** Sube o baja una regla un puesto. En los extremos no hace nada. */
export async function moveRuleForUser(userId: string, id: string, direction: unknown): Promise<void> {
  const step = parseOrThrow(z.enum(["up", "down"]), direction) === "up" ? -1 : 1;
  await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const rules = await listRules(userId);
    const from = rules.findIndex((rule) => rule.id === id);
    if (from === -1) throw ruleGone();
    const to = from + step;
    if (to < 0 || to >= rules.length) return;
    [rules[from], rules[to]] = [rules[to], rules[from]];
    const moved = rules.map((rule, position) => ({ ...rule, position })).filter((rule, i) => rule.position !== rules[i].position);
    if (moved.length > 0) await tables.rules.putMany(userId, moved);
  });
}

/** Borra la regla. Lo que ya puso en los movimientos se queda. */
export async function deleteRuleForUser(userId: string, id: string): Promise<void> {
  // Con cerrojo, o un cambio de orden a la vez podría volver a escribirla.
  await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    if (!(await tables.rules.delete(userId, id))) throw ruleGone();
  });
}

// ───────────────────────── Movimientos que ya existen ─────────────────────────

const PREVIEW_SAMPLES = 3;

interface Pending {
  tx: Transaction;
  changes: RuleChanges;
}

/** Movimientos que la regla cambiaría hoy, del más reciente al más antiguo. */
function pendingFor(rule: TransactionRule, rules: readonly TransactionRule[], transactions: Transaction[]): Pending[] {
  if (!rule.enabled) return [];
  const engine = createRuleEngine(rules);
  return sortTransactions(transactions).flatMap((tx) => {
    const changes = changesByRule(engine, rule, tx);
    return changes ? [{ tx, changes }] : [];
  });
}

async function loadRule(userId: string, id: string): Promise<{ rule: TransactionRule; rules: TransactionRule[]; transactions: Transaction[] }> {
  const [rules, transactions] = await Promise.all([tables.rules.all(userId), loadTransactions(userId)]);
  const rule = rules.find((r) => r.id === id);
  if (!rule) throw ruleGone();
  return { rule, rules, transactions };
}

/** A cuántos movimientos ya apuntados cambiaría la regla. No escribe nada. */
export async function previewRuleForUser(userId: string, id: string): Promise<RulePreview> {
  const { rule, rules, transactions } = await loadRule(userId, id);
  const pending = pendingFor(rule, rules, transactions);
  // Sola, sin las que van antes: si así cambiaría más, es que en esos manda otra.
  const alone = pendingFor(rule, [rule], transactions);
  return {
    count: pending.length,
    outranked: Math.max(0, alone.length - pending.length),
    samples: pending.slice(0, PREVIEW_SAMPLES).map(({ tx, changes }) => ({
      id: tx.id,
      kind: tx.kind,
      date: tx.date,
      amountCents: tx.amountCents,
      currency: tx.currency,
      merchant: tx.merchant,
      categoryId: tx.categoryId,
      changes,
    })),
  };
}

const runKey = (userId: string) => userKey(userId, LAST_RULE_RUN_KEY);
const RUN_FIELD = "run";
const partField = (index: number) => `part:${index}`;

/** La última regla aplicada a lo ya apuntado, si aún se puede deshacer. */
export function getLastRuleRun(userId: string): Promise<RuleRun | null> {
  return kv.hget<RuleRun>(runKey(userId), RUN_FIELD);
}

/** Cómo estaba, de lo que va a cambiar. */
function before({ tx, changes }: Pending): RuleRunChange {
  const had = tx.tagIds ?? [];
  return {
    id: tx.id,
    ...(changes.categoryId ? { categoryId: tx.categoryId } : {}),
    ...(changes.merchant ? { merchant: tx.merchant } : {}),
    ...(changes.tagIds ? { tagIds: changes.tagIds.filter((id) => !had.includes(id)) } : {}),
  };
}

/** Lo que necesita `ruleTitle` para resumir la regla en el idioma de la petición. */
async function titleOf(userId: string, rule: TransactionRule): Promise<string> {
  const [tags, custom, accounts] = await Promise.all([tables.tags.all(userId), tables.categories.all(userId), tables.accounts.all(userId)]);
  return ruleTitle(rule, { tags, categories: mergeUserCategories(custom), accounts }, i18nFor(currentLang()));
}

/**
 * Aplica la regla a los movimientos que ya hay, incluidos los clasificados a mano: solo se llama
 * cuando la persona lo pide. Cada tanda guarda a la vez los movimientos y cómo estaban, así que lo
 * que se haya escrito siempre se puede deshacer.
 */
export async function applyRuleToExistingForUser(userId: string, id: string): Promise<RuleRun> {
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const { rule, rules, transactions } = await loadRule(userId, id);
      const pending = pendingFor(rule, rules, transactions);
      if (pending.length === 0) throw new ApiError(409, tr("Ya no hay ningún movimiento que cambiar.", "There are no transactions left to change."));
      const now = Date.now();
      const parts = chunksOf(pending.map(before));
      const run: RuleRun = {
        id: newId(),
        ruleId: rule.id,
        ruleName: await titleOf(userId, rule),
        count: pending.length,
        categoryId: rule.actions.categoryId,
        merchant: rule.actions.merchant,
        parts: parts.length,
        createdAt: now,
      };
      const rows = pending.map(({ tx, changes: { tagIds, ...rest } }) => withTags({ ...tx, ...rest }, tagIds ?? tx.tagIds ?? [], now));
      const key = runKey(userId);
      await writeTransactions(userId, rows, {
        first: [
          { op: "del", key },
          { op: "hset", key, field: RUN_FIELD, value: run },
        ],
        perChunk: (i) => [{ op: "hset", key, field: partField(i), value: parts[i] }],
      });
      return run;
    },
    { ttlMs: 30_000 },
  );
}

/**
 * Deja los movimientos como estaban. Lo que se haya cambiado a mano después de aplicar la regla se
 * respeta, y lo borrado no vuelve. La regla sigue activa para lo nuevo.
 */
export async function undoRuleRunForUser(userId: string, id: unknown): Promise<{ restored: number }> {
  const runId = parseOrThrow(idSchema, id);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const key = runKey(userId);
      const run = await getLastRuleRun(userId);
      if (run?.id !== runId) {
        throw new ApiError(404, tr("Eso ya no se puede deshacer: solo se guarda la última regla aplicada.", "That can't be undone any more: only the last rule applied is kept."));
      }
      const saved = await kv.hmget<RuleRunChange[]>(key, Array.from({ length: run.parts }, (_, i) => partField(i)));
      const changes = new Map(saved.flatMap((part) => part ?? []).map((change) => [change.id, change]));
      const [transactions, custom] = await Promise.all([loadTransactions(userId), tables.categories.all(userId)]);
      const own = new Set(custom.map((c) => c.id));
      const now = Date.now();
      const rows = transactions.flatMap((tx) => {
        const change = changes.get(tx.id);
        const next = change ? restore(tx, change, run, (categoryId) => isDefaultCategoryId(categoryId) || own.has(categoryId), now) : null;
        return next ? [next] : [];
      });
      await writeTransactions(userId, rows, { last: [{ op: "del", key }] });
      return { restored: rows.length };
    },
    { ttlMs: 30_000 },
  );
}

function restore(tx: Transaction, change: RuleRunChange, run: RuleRun, exists: (categoryId: string) => boolean, now: number): Transaction | null {
  const next = { ...tx };
  let touched = false;
  if (change.categoryId && tx.categoryId === run.categoryId) {
    next.categoryId = exists(change.categoryId) ? change.categoryId : FALLBACK_CATEGORY[tx.kind];
    touched = true;
  }
  if (change.merchant !== undefined && tx.merchant === run.merchant) {
    next.merchant = change.merchant;
    touched = true;
  }
  const had = tx.tagIds ?? [];
  const tagIds = had.filter((id) => !change.tagIds?.includes(id));
  if (tagIds.length < had.length) touched = true;
  return touched ? withTags(next, tagIds, now) : null;
}

// ───────────────────────── Página ─────────────────────────

export interface RulesPageData {
  baseCurrency: string;
  rules: TransactionRule[];
  tags: Tag[];
  /** Movimientos que llevan cada etiqueta. */
  usage: Record<string, number>;
  categories: Category[];
  accounts: MoneyAccount[];
  lastRun: RuleRun | null;
  /** Movimiento del que sale la regla que se quiere crear, si la URL lo pide. */
  from: Transaction | null;
}

/** Todo lo que necesita /app/reglas: 7 órdenes en paralelo. */
export async function loadRulesPage(userId: string, fromId?: string): Promise<RulesPageData> {
  const [settings, rules, tags, custom, accounts, transactions, lastRun] = await Promise.all([
    getUserSettings(userId),
    listRules(userId),
    tables.tags.all(userId),
    tables.categories.all(userId),
    listAccounts(userId),
    loadTransactions(userId),
    getLastRuleRun(userId),
  ]);
  const usage: Record<string, number> = {};
  for (const tx of transactions) for (const id of tx.tagIds ?? []) usage[id] = (usage[id] ?? 0) + 1;
  return {
    baseCurrency: settings.baseCurrency,
    rules,
    tags: sortTags(tags),
    usage,
    categories: mergeUserCategories(custom),
    accounts,
    lastRun,
    from: fromId ? (transactions.find((tx) => tx.id === fromId) ?? null) : null,
  };
}

import "server-only";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { unlockFrames } from "@/features/profile/server/service";
import { loadMovementsData } from "@/features/transactions/queries";
import { toTransactionDTO } from "@/features/transactions/types";
import { DAILY_KEY, LockTimeoutError, kv, tables, userKey, withUserLock } from "@/lib/db";
import type { DailyRecord, DailyState } from "@/lib/db/schema";
import { addDays, todayISO, type ISODate } from "@/lib/dates";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { CLOSE_XP, MISSED_XP, PERSONAL_XP, VELORA_XP, framesBetween, levelOf, xpForLevel } from "../levels";
import { findPersonalGoal, type PersonalGoal } from "../personal-goals";
import { personalGoalOn, pickVelora, planOn, withPlan } from "../pick";
import { breakingPurchase, evaluate, liveState, purchaseToFix, purchasesMissingTime, windowIsOver, type DayFacts, type GoalRule, type Outcome } from "../rules";
import { liveStreak, mondayOf, nextStreak } from "../streak";
import { capitalize, goalText } from "../text";
import type { ClosedGoal, CloseResult, DailyView, GoalAction, LiveGoal, LivePart } from "../types";
import { veloraGoal } from "../velora-goals";
import { dayFacts, isGoalPurchase, minutesInZone, needsMet, type DailyData } from "./facts";

/**
 * «Tu día»: cerrar el día de ayer, la experiencia y las dos metas.
 *
 * Nada suma durante el día: al cerrar uno se mira lo apuntado, se dan sus puntos y salen las metas del
 * siguiente. Así no hay que quitarle a nadie puntos que ya había visto porque aparezca un ticket.
 */

/** Días que se guardan, y los que se vuelven a mirar por si aparece un gasto. */
const KEPT_DAYS = 14;
const REVIEWED_DAYS = 7;

const stateKey = (userId: string) => userKey(userId, DAILY_KEY);

/** Cuántas veces sale y se consigue cada meta, sin decir a quién: sirve para retirar las que no salen nunca o siempre. */
export const GOAL_STATS_KEY = "stats:goals";

export const readDailyState = (userId: string): Promise<DailyState | null> => kv.get<DailyState>(stateKey(userId));

const recordOf = (state: DailyState | null, date: ISODate): DailyRecord | undefined => state?.days.find((d) => d.date === date);

const withRecord = (days: readonly DailyRecord[], record: DailyRecord): DailyRecord[] =>
  [...days.filter((d) => d.date !== record.date), record].sort((a, b) => a.date.localeCompare(b.date)).slice(-KEPT_DAYS);

/** Todo lo que hace falta para mirar las metas. 7 órdenes. */
async function loadDailyData(userId: string, timeZone: string): Promise<DailyData> {
  const [settings, movements, accounts, transfers] = await Promise.all([getUserSettings(userId), loadMovementsData(userId), tables.accounts.all(userId), tables.transfers.all(userId)]);
  return { ...movements, fxCache: new Map(), accounts, transfers, currency: settings.baseCurrency, timeZone };
}

async function locked<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  try {
    // Más de lo habitual: dentro puede esperar al cerrojo del perfil.
    return await withUserLock(userId, "diario", fn, { ttlMs: 20_000 });
  } catch (error) {
    if (error instanceof LockTimeoutError) throw new ApiError(409, tr(error.message, "Another operation is in progress. Try again in a few seconds."));
    throw error;
  }
}

async function requireState(userId: string): Promise<DailyState> {
  const state = await readDailyState(userId);
  if (!state) throw new ApiError(409, tr("Empieza tu día antes de elegir una meta.", "Start your day before choosing a goal."));
  return state;
}

// ───────────────────────── Cerrar un día ─────────────────────────

const outcomeOf = (rules: readonly GoalRule[], facts: DayFacts): Outcome => {
  const outcomes = rules.map((rule) => evaluate(rule, facts));
  return outcomes.includes("failed") ? "failed" : outcomes.includes("time") ? "time" : "met";
};

interface DayResult {
  facts: DayFacts;
  velora: { index: number; rules: GoalRule[]; outcome: Outcome; xp: number } | null;
  personal: { goal: PersonalGoal; outcome: Outcome; xp: number } | null;
}

async function resultOf(userId: string, data: DailyData, date: ISODate, veloraIndex: number | null, personal: PersonalGoal | null): Promise<DayResult> {
  const facts = await dayFacts(userId, data, date);
  const pieces = veloraIndex === null ? null : veloraGoal(veloraIndex);
  const veloraRules = pieces?.map((p) => p.rule) ?? [];
  const veloraOutcome = outcomeOf(veloraRules, facts);
  const personalOutcome = personal && evaluate(personal.rule, facts);
  return {
    facts,
    velora: veloraIndex === null || !pieces ? null : { index: veloraIndex, rules: veloraRules, outcome: veloraOutcome, xp: veloraOutcome === "met" ? VELORA_XP : MISSED_XP },
    personal: personal && personalOutcome ? { goal: personal, outcome: personalOutcome, xp: personalOutcome === "met" ? PERSONAL_XP : MISSED_XP } : null,
  };
}

const gainOf = ({ velora, personal }: Pick<DayResult, "velora" | "personal">): number => CLOSE_XP + (velora?.xp ?? 0) + (personal?.xp ?? 0);

/** Metas ya cobradas que dejan de valer porque después ha aparecido un gasto de ese día. */
async function reviewPastDays(userId: string, data: DailyData, days: readonly DailyRecord[], yesterday: ISODate) {
  const revoked: CloseResult["revoked"] = [];
  const reviewed = await Promise.all(
    days.map(async (record): Promise<DailyRecord> => {
      const { date, closedAt } = record;
      if (!closedAt || date >= yesterday || date < addDays(yesterday, -REVIEWED_DAYS) || !(record.veloraMet || record.personal?.met)) return record;
      const changed = data.transactions.some((tx) => tx.date === date && isGoalPurchase(tx) && Math.max(tx.createdAt, tx.updatedAt) > closedAt);
      if (!changed) return record;
      const { velora, personal } = await resultOf(userId, data, date, record.velora, record.personal ? findPersonalGoal(record.personal.goal) : null);
      const next = { ...record };
      let xp = 0;
      if (record.veloraMet && velora && velora.outcome !== "met") {
        next.veloraMet = false;
        xp += VELORA_XP - MISSED_XP;
      }
      if (record.personal?.met && personal && personal.outcome !== "met") {
        next.personal = { ...record.personal, met: false };
        xp += PERSONAL_XP - MISSED_XP;
      }
      if (xp > 0) revoked.push({ date, xp });
      return next;
    }),
  );
  return { days: reviewed, revoked };
}

/**
 * Cierra el día de ayer y saca las metas de hoy. `day` es el día que la persona estaba viendo: si ha pasado
 * la medianoche con la pantalla abierta, no se cierra otro distinto. Repetirlo no suma dos veces.
 */
export async function closeYesterday(userId: string, day: unknown, timeZone: string, now = new Date()): Promise<CloseResult> {
  const today = todayISO();
  if (day !== today) throw new ApiError(409, tr("Ya es otro día. Vuelve a mirarlo antes de cerrar.", "It’s a new day. Take another look before closing."));
  const yesterday = addDays(today, -1);
  const data = await loadDailyData(userId, timeZone);
  const todayFacts = await dayFacts(userId, data, today);

  const { result, counted } = await locked(userId, async () => {
    const state = await readDailyState(userId);
    if (state && state.lastDay >= today) {
      return { result: { gained: 0, level: levelOf(state.xp), leveledUp: false, frames: [], revoked: [] } satisfies CloseResult, counted: null };
    }
    const at = now.getTime();
    const seed = state?.seed ?? randomInt(2 ** 31);
    const record = recordOf(state, yesterday);
    const closed = state ? await resultOf(userId, data, yesterday, record?.velora ?? null, personalGoalOn(state.personal, yesterday)) : null;
    const { days, revoked } = await reviewPastDays(userId, data, state?.days ?? [], yesterday);

    const picked = pickVelora(
      { seed, seen: state?.seen ?? [] },
      { facts: todayFacts, has: needsMet(data, todayFacts, today), now: minutesInZone(now, timeZone), personal: personalGoalOn(state?.personal ?? [], today)?.id ?? null },
    );
    const gained = closed ? gainOf(closed) : CLOSE_XP;
    const before = state?.xp ?? 0;
    const xp = Math.max(0, before - revoked.reduce((sum, r) => sum + r.xp, 0)) + gained;
    const level = levelOf(xp);
    const frames = framesBetween(levelOf(before), level);
    // Primero el marco: si fallara lo siguiente, se repite; al revés se quedaría sin él.
    if (frames.length > 0) await unlockFrames(userId, frames);

    const closedRecord: DailyRecord = {
      ...(record ?? { date: yesterday, entered: false, velora: null }),
      closedAt: at,
      ...(closed?.velora && { veloraMet: closed.velora.outcome === "met" }),
      ...(closed?.personal && { personal: { goal: closed.personal.goal.id, met: closed.personal.outcome === "met" } }),
    };
    const next: DailyState = {
      xp,
      lastDay: today,
      streak: state ? nextStreak(state, today) : 1,
      seed,
      seen: picked.seen,
      personal: state?.personal ?? [],
      days: withRecord(state ? withRecord(days, closedRecord) : days, { date: today, entered: true, velora: picked.goal }),
      createdAt: state?.createdAt ?? at,
      updatedAt: at,
    };
    await kv.set(stateKey(userId), next);
    return { result: { gained, level, leveledUp: level > levelOf(before), frames, revoked } satisfies CloseResult, counted: closed };
  });

  if (counted) await countGoals(counted);
  return result;
}

/** Solo estadística: si falla, no estropea el cierre del día. */
async function countGoals({ velora, personal }: DayResult): Promise<void> {
  const field = (name: string, outcome: Outcome) => `${name}:${outcome === "met" ? "ok" : "no"}`;
  const fields = [...(velora ? [field(`v${velora.index}`, velora.outcome)] : []), ...(personal ? [field(`p:${personal.goal.id}`, personal.outcome)] : [])];
  await Promise.all(fields.map((name) => kv.hincrby(GOAL_STATS_KEY, name, 1))).catch(() => undefined);
}

// ───────────────────────── Elegir las metas ─────────────────────────

/** Cambia la meta de Velora de hoy por la siguiente. Una vez al día, y no para librarse de una ya rota. */
export async function swapVelora(userId: string, timeZone: string, now = new Date()): Promise<void> {
  const today = todayISO();
  const data = await loadDailyData(userId, timeZone);
  const facts = await dayFacts(userId, data, today);
  await locked(userId, async () => {
    const state = await requireState(userId);
    const record = recordOf(state, today);
    if (!record?.entered) throw new ApiError(409, tr("Cierra antes el día de ayer.", "Close yesterday first."));
    if (record.swapped) throw new ApiError(409, tr("Ya la has cambiado hoy. Mañana sale otra.", "You’ve already swapped it today. You’ll get another one tomorrow."));
    const minutes = minutesInZone(now, timeZone);
    if (record.velora !== null && isBroken(record.velora, facts, minutes)) {
      throw new ApiError(409, tr("Esta ya no ha salido, así que no se puede cambiar.", "This one is already missed, so it can’t be swapped."));
    }
    const picked = pickVelora(state, { facts, has: needsMet(data, facts, today), now: minutes, personal: personalGoalOn(state.personal, today)?.id ?? null });
    if (picked.goal === null) throw new ApiError(409, tr("Hoy no queda otra que puedas cumplir.", "There’s no other goal you could still meet today."));
    const days = withRecord(state.days, { ...record, velora: picked.goal, swapped: true });
    await kv.set(stateKey(userId), { ...state, seen: picked.seen, days, updatedAt: now.getTime() } satisfies DailyState);
  });
}

const isBroken = (index: number, facts: DayFacts, minutes: number): boolean => veloraGoal(index)?.some((p) => liveState(p.rule, facts, minutes) === "broken") ?? false;

const planSchema = z
  .object({ goal: z.string().max(64).nullable(), weekdays: z.array(z.number().int().min(1).max(7)).max(7) })
  .refine((v) => v.goal === null || findPersonalGoal(v.goal) !== null, { path: ["goal"], error: () => tr("Esa meta ya no existe. Elige otra.", "That goal no longer exists. Choose another one.") })
  .refine((v) => v.goal === null || v.weekdays.length > 0, { path: ["weekdays"], error: () => tr("Elige al menos un día.", "Choose at least one day.") });

/** Elige la meta propia y los días en que cuenta. Con `goal: null` se la quita. */
export async function choosePersonal(userId: string, input: unknown, timeZone: string, now = new Date()): Promise<{ startsTomorrow: boolean }> {
  const { goal, weekdays } = parseOrThrow(planSchema, input);
  const today = todayISO();
  const chosen = goal ? findPersonalGoal(goal) : null;
  const data = await loadDailyData(userId, timeZone);
  const facts = await dayFacts(userId, data, today);
  const minutes = minutesInZone(now, timeZone);
  // Si hoy ya está rota o se ha pasado su hora, no tendría sentido empezarla ahora.
  const startToday = chosen !== null && !windowIsOver(chosen.rule, minutes) && !["broken", "time"].includes(liveState(chosen.rule, facts, minutes));
  return locked(userId, async () => {
    const state = await requireState(userId);
    const personal = withPlan(state.personal, { goal, weekdays: [...new Set(weekdays)].sort() }, today, startToday);
    await kv.set(stateKey(userId), { ...state, personal, updatedAt: now.getTime() } satisfies DailyState);
    return { startsTomorrow: (personal.at(-1)?.from ?? today) > today };
  });
}

// ───────────────────────── Lo que se enseña ─────────────────────────

/** Todo lo que enseña la tarjeta «Tu día». Una orden, si los datos ya están cargados. */
export async function getDailyView(userId: string, data: DailyData, now = new Date()): Promise<DailyView> {
  const lang = currentLang();
  const { currency, timeZone } = data;
  const today = todayISO();
  const yesterday = addDays(today, -1);
  const text = (goal: { text: PersonalGoal["text"] }) => goalText(goal.text, lang, currency);
  const state = await readDailyState(userId);
  if (!state) return { phase: "new", today, yesterday, gain: CLOSE_XP };

  const level = levelOf(state.xp);
  const [from, to] = [xpForLevel(level), xpForLevel(level + 1)];
  const monday = mondayOf(today);
  const base = {
    today,
    yesterday,
    streak: liveStreak(state, today),
    level,
    progress: (state.xp - from) / (to - from),
    xpToNext: to - state.xp,
    week: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      return { date, entered: recordOf(state, date)?.entered ?? false };
    }),
  };

  if (state.lastDay < today) {
    const result = await resultOf(userId, data, yesterday, recordOf(state, yesterday)?.velora ?? null, personalGoalOn(state.personal, yesterday));
    const { facts, velora, personal } = result;
    // Solo se pide la hora cuando decide algo: si la meta ya no ha salido, da igual.
    const rules = [...(velora?.outcome === "time" ? velora.rules : []), ...(personal?.outcome === "time" ? [personal.goal.rule] : [])];
    const untimed = new Set(rules.flatMap((rule) => purchasesMissingTime(rule, facts).map((p) => p.id)));
    const pieces = velora && veloraGoal(velora.index);
    const [first, second] = pieces?.map(text) ?? [];
    return {
      ...base,
      phase: "close",
      expenses: data.transactions
        .filter((tx) => tx.date === yesterday && tx.kind === "expense" && !tx.createdBy)
        // Primero las que no tienen hora: son las que hay que mirar.
        .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.createdAt - b.createdAt)
        .map((tx) => ({ transaction: toTransactionDTO(tx), counts: isGoalPurchase(tx), needsTime: untimed.has(tx.id) })),
      velora: velora && pieces ? ({ text: capitalize(tr(`${first} y ${second}`, `${first} and ${second}`)), outcome: velora.outcome, xp: velora.xp } satisfies ClosedGoal) : null,
      personal: personal ? ({ text: text(personal.goal), outcome: personal.outcome, xp: personal.xp } satisfies ClosedGoal) : null,
      gain: gainOf(result),
    };
  }

  const facts = await dayFacts(userId, data, today);
  const minutes = minutesInZone(now, timeZone);
  const part = (goal: { text: PersonalGoal["text"]; rule: GoalRule }): LivePart => {
    const live = liveState(goal.rule, facts, minutes);
    return { text: capitalize(text(goal)), state: live, action: actionFor(goal.rule, facts, live, data) };
  };
  const live = (goals: readonly { text: PersonalGoal["text"]; rule: GoalRule }[], max: number): LiveGoal => {
    const parts = goals.map(part);
    const index = parts.findIndex((p) => p.state === "broken");
    const broken = index >= 0;
    const breaker = broken ? breakingPurchase(goals[index].rule, facts) : null;
    const brokenAt = data.transactions.find((tx) => tx.id === breaker?.id)?.time ?? null;
    // Con una parte rota ya no hay nada que hacer por la otra: ni acciones ni avisos de que le falta algo.
    const settled = (p: LivePart): LivePart => ({ ...p, state: p.state === "time" || p.state === "todo" ? "idle" : p.state, action: null });
    return { parts: broken ? parts.map(settled) : parts, broken, brokenAt, xp: broken ? MISSED_XP : max };
  };
  const record = recordOf(state, today);
  const pieces = record && record.velora !== null ? veloraGoal(record.velora) : null;
  const personal = personalGoalOn(state.personal, today);
  const latest = state.personal.at(-1);
  const latestGoal = latest?.goal ? findPersonalGoal(latest.goal) : null;
  const velora = pieces && live(pieces, VELORA_XP);
  return {
    ...base,
    phase: "open",
    velora: velora && { ...velora, canSwap: !record?.swapped && !velora.broken },
    personal: personal && live([personal], PERSONAL_XP),
    plan: latest && latestGoal ? { goal: latestGoal.id, text: text(latestGoal), weekdays: latest.weekdays, startsTomorrow: planOn(state.personal, today) !== latest } : null,
    has: [...needsMet(data, facts, today)],
  };
}

/** Lo que se puede hacer desde la tarjeta para cumplir esa parte. */
function actionFor(rule: GoalRule, facts: DayFacts, state: LivePart["state"], data: DailyData): GoalAction | null {
  const edit = (missing: "time" | "note" | "other"): GoalAction | null => {
    const id = purchaseToFix(rule, facts)?.id;
    const tx = id && data.transactions.find((x) => x.id === id);
    return tx ? { type: "edit", transaction: toTransactionDTO(tx), missing } : null;
  };
  if (state === "time") return edit("time");
  if (rule.type === "save") return state === "todo" ? { type: "save" } : null;
  if (rule.type !== "biggest" && rule.type !== "every" && rule.type !== "some" && rule.type !== "sameMethod") return null;
  if (rule.type === "sameMethod") return state === "todo" ? edit("other") : null;
  if (rule.has === "receipt") return state === "todo" || state === "idle" ? { type: "scan" } : null;
  return state === "todo" ? edit(rule.has === "note" ? "note" : "other") : null;
}

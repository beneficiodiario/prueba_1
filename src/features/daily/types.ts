import type { FrameId } from "@/features/profile/catalog";
import type { TransactionDTO } from "@/features/transactions/types";
import type { ISODate } from "@/lib/dates";
import type { GoalNeed, LiveState, Outcome } from "./rules";

/** Lo que la persona puede hacer ahora mismo por esa parte de la meta. */
export type GoalAction = { type: "scan" } | { type: "save" } | { type: "edit"; transaction: TransactionDTO; missing: "time" | "note" | "other" };

export interface LivePart {
  text: string;
  state: LiveState;
  action: GoalAction | null;
}

export interface LiveGoal {
  parts: LivePart[];
  /** Lo que dará al cerrar el día si acaba como va ahora. */
  xp: number;
  broken: boolean;
  /** Hora de la compra que la rompió, "HH:MM", si se sabe. */
  brokenAt: string | null;
}

export interface ClosedGoal {
  text: string;
  outcome: Outcome;
  xp: number;
}

export interface DayExpense {
  transaction: TransactionDTO;
  /** Los recibos, la salud o los estudios no cuentan para las metas. */
  counts: boolean;
  /** Sin su hora no se sabe si se ha cumplido una meta. */
  needsTime: boolean;
}

export interface PlanView {
  goal: string;
  text: string;
  weekdays: number[];
  startsTomorrow: boolean;
}

interface DailyBase {
  today: ISODate;
  yesterday: ISODate;
}

export interface NotStarted extends DailyBase {
  phase: "new";
  gain: number;
}

interface Started extends DailyBase {
  streak: number;
  level: number;
  /** De 0 a 1, lo que lleva del nivel. */
  progress: number;
  xpToNext: number;
  /** De lunes a domingo. */
  week: { date: ISODate; entered: boolean }[];
}

/** Falta cerrar el día de ayer. */
export interface ToClose extends Started {
  phase: "close";
  expenses: DayExpense[];
  velora: ClosedGoal | null;
  personal: ClosedGoal | null;
  gain: number;
}

/** Ya está cerrado: hoy toca cumplir las metas. */
export interface InProgress extends Started {
  phase: "open";
  velora: (LiveGoal & { canSwap: boolean }) | null;
  personal: LiveGoal | null;
  /** La última que ha elegido, aunque hoy descanse o empiece mañana. */
  plan: PlanView | null;
  /** Para no ofrecerle metas que piden algo que no tiene. */
  has: GoalNeed[];
}

export type DailyView = NotStarted | ToClose | InProgress;

export interface CloseResult {
  gained: number;
  level: number;
  leveledUp: boolean;
  frames: FrameId[];
  /** Metas que se habían dado por buenas y ya no lo son: apareció un gasto de ese día. */
  revoked: { date: ISODate; xp: number }[];
}

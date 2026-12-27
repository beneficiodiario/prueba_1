import { toAccountOption } from "@/features/accounts/calc";
import { buildGoalViews, byNearest, byTurn, type GoalView } from "@/features/goals/calc";
import { GoalScreen, type GoalScreenProps } from "@/features/goals/components/goal-screen";
import { GoalsView, type GoalsViewProps } from "@/features/goals/components/goals-view";
import type { GoalAccountOption } from "@/features/goals/service";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { sum } from "@/features/onboarding/sample-totals";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

/** Igual que `listGoalAccounts`. */
function goalAccounts({ accounts, goals }: DemoState): GoalAccountOption[] {
  const live = goals.filter((g) => !g.archived).sort(byTurn);
  return accounts.map((account) => ({ ...toAccountOption(account), goals: live.filter((g) => g.accountId === account.id).map(({ id, name }) => ({ id, name })) }));
}

export function goalsProps(state: DemoState, { today }: View): GoalsViewProps {
  const views = buildGoalViews(state.goals, state, today);
  const active = views.filter((v) => v.archivedAt === null).sort(byNearest);
  const withProgress = active.filter((v) => v.progress);
  return {
    active,
    archived: views.filter((v) => v.archivedAt !== null).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0)),
    savedCents: sum(withProgress, (v) => v.progress?.savedCents ?? 0),
    targetCents: sum(withProgress, (v) => v.targetCents),
    approximate: false,
    accounts: goalAccounts(state),
    baseCurrency: SAMPLE_CURRENCY,
    today,
  };
}

/** Igual que `getGoalDetail`. null si no existe. */
export function goalProps(state: DemoState, { today }: View, id: string): GoalScreenProps | null {
  const views = buildGoalViews(state.goals, state, today);
  const row = state.goals.find((g) => g.id === id);
  const goal = views.find((v) => v.id === id);
  if (!row || !goal) return null;
  const accountOf = (view: GoalView) => (view.source.kind === "account" ? view.source.account.id : null);
  const accountId = accountOf(goal);
  return {
    goal,
    accountId: row.accountId,
    contributions: [...row.contributions].reverse().sort((a, b) => b.date.localeCompare(a.date)),
    queue: accountId ? views.filter((v) => accountOf(v) === accountId).sort(byTurn) : [],
    accounts: goalAccounts(state),
    baseCurrency: SAMPLE_CURRENCY,
    today,
  };
}

export default function GoalsScreen({ state, view, id }: ScreenProps) {
  const detail = id === null ? null : goalProps(state, view, id);
  return detail ? <GoalScreen {...detail} /> : <GoalsView {...goalsProps(state, view)} />;
}

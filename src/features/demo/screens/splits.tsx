import { toAccountOption } from "@/features/accounts/calc";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { sum } from "@/features/onboarding/sample-totals";
import { balance, toSplitView } from "@/features/splits/calc";
import { SplitsView, type SplitsViewProps } from "@/features/splits/components/splits-view";
import { mergeCategories } from "@/lib/categories";
import { liveSplits, type DemoState } from "../state";
import type { ScreenProps, View } from "./types";

/** Igual que `app/dividir/page.tsx`. */
export function splitsProps(state: DemoState, { today }: View): SplitsViewProps {
  const splits = liveSplits(state.splits, state.transactions).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const open = splits.map(balance).filter((s) => !s.settled);
  return {
    splits: splits.map((split) => toSplitView(split)),
    totals: { owedCents: sum(open, (s) => s.owedCents), openCount: open.length, approximate: false },
    categories: mergeCategories().filter((c) => c.kind === "expense"),
    accounts: state.accounts.map(toAccountOption),
    currency: SAMPLE_CURRENCY,
    today,
    payerName: "",
  };
}

export default function SplitsScreen({ state, view }: ScreenProps) {
  return <SplitsView {...splitsProps(state, view)} />;
}

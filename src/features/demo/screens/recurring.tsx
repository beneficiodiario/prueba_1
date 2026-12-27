import { useMemo } from "react";
import { toAccountOption } from "@/features/accounts/calc";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { isFinished, summarize } from "@/features/recurring/calc";
import { RecurringView, type RecurringViewProps } from "@/features/recurring/components/recurring-view";
import { detectRecurring, type Suggestion } from "@/features/recurring/detect";
import { mergeCategories } from "@/lib/categories";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

/** Igual que `app/recurrentes/page.tsx`. */
export function recurringProps({ recurring, accounts }: DemoState, { today, locale }: View): Omit<RecurringViewProps, "suggestions"> {
  const rows = [...recurring].sort((a, b) => a.chargeDay - b.chargeDay || a.name.localeCompare(b.name, locale));
  return {
    rows,
    totals: { ...summarize(rows.filter((row) => !isFinished(row, today)), today), approximate: false },
    categories: mergeCategories(),
    accounts: accounts.map(toAccountOption),
    currency: SAMPLE_CURRENCY,
    today,
  };
}

export const suggestionsFor = ({ transactions, recurring, dismissed }: DemoState, { today }: View): Suggestion[] => detectRecurring(transactions, recurring, today, dismissed);

export default function RecurringScreen({ state, view }: ScreenProps) {
  // La pantalla las espera como promesa: tiene que ser la misma mientras no cambien los datos.
  const suggestions = useMemo(() => Promise.resolve(suggestionsFor(state, view)), [state, view]);
  return <RecurringView {...recurringProps(state, view)} suggestions={suggestions} />;
}

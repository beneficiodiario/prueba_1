import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { propertyViews, sum } from "@/features/onboarding/sample-totals";
import { isLinkable } from "@/features/property/calc";
import { PropertiesView, type PropertiesViewProps } from "@/features/property/components/properties-view";
import { PropertyScreen, type PropertyScreenProps } from "@/features/property/components/property-screen";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

export function propertiesProps(state: DemoState, { today }: View): PropertiesViewProps {
  const views = propertyViews(state, today);
  const valueCents = sum(views, (v) => v.ownValueCents);
  const debtCents = sum(views, (v) => v.debt?.ownCents ?? 0);
  return { views, totals: { valueCents, debtCents, equityCents: valueCents - debtCents }, approximate: false, baseCurrency: SAMPLE_CURRENCY, openNew: false };
}

/** Igual que `getPropertyDetail`. null si no existe. */
export function propertyProps(state: DemoState, { today, locale }: View, id: string): PropertyScreenProps | null {
  const view = propertyViews(state, today).find((v) => v.property.id === id);
  if (!view) return null;
  const linkedTo = (recurringId: string) => state.properties.find((p) => p.debt?.type === "recurring" && p.debt.recurringId === recurringId)?.id;
  return {
    view,
    linkable: state.recurring
      .filter((row) => linkedTo(row.id) === id || (isLinkable(row, today) && row.currency === view.property.currency && !linkedTo(row.id)))
      .sort((a, b) => a.name.localeCompare(b.name, locale))
      .map(({ id: recurringId, kind, name, currency, pendingCents, monthlyCents }) => ({ id: recurringId, kind, name, currency, pendingCents, monthlyCents })),
    baseCurrency: SAMPLE_CURRENCY,
    today,
  };
}

export default function PropertiesScreen({ state, view, id }: ScreenProps) {
  const detail = id === null ? null : propertyProps(state, view, id);
  return detail ? <PropertyScreen key={id} {...detail} /> : <PropertiesView {...propertiesProps(state, view)} />;
}

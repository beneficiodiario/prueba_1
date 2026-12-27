import type { ComponentProps } from "react";
import { toAccountOption } from "@/features/accounts/calc";
import { AssetScreen, type AssetScreenProps } from "@/features/investments/components/asset-screen";
import { PortfolioScreen } from "@/features/investments/components/portfolio-screen";
import { convertParts, incomeTotals, netCentsOf, yearOf, type PaymentView } from "@/features/investments/dividends/calc";
import { IncomeScreen } from "@/features/investments/dividends/components/income-screen";
import { paysIncome } from "@/features/investments/products";
import { INCOME_PATH } from "@/features/investments/types";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { sampleOperations, samplePortfolio } from "@/features/onboarding/sample-portfolio";
import type { DemoState } from "../state";
import type { ScreenProps, View } from "./types";

/** Igual que `listPayments`: del más reciente al más antiguo. */
const paymentsOf = ({ payments }: DemoState, assetId?: string): PaymentView[] =>
  payments
    .filter((p) => !assetId || p.assetId === assetId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .map((p) => {
      const { id, type, date, grossCents, originTaxCents, spainTaxCents, currency, accountId, receivedCents, note } = p;
      return { id, assetId: p.assetId, type, date, grossCents, originTaxCents, spainTaxCents, currency, accountId, receivedCents, note, netCents: netCentsOf(p), base: convertParts(p, 1, SAMPLE_CURRENCY) };
    });

export function portfolioProps(state: DemoState, { today, lang }: View): ComponentProps<typeof PortfolioScreen> {
  const payments = paymentsOf(state);
  const year = today.slice(0, 4);
  return {
    initial: samplePortfolio(state, today, lang),
    income: { year, yearNetCents: incomeTotals(payments.filter((p) => yearOf(p) === year)).netCents, totalNetCents: incomeTotals(payments).netCents },
    openAdd: false,
    connections: false,
  };
}

/** Igual que `getAssetDetail`. null si no existe. */
export function assetProps(state: DemoState, { today, lang }: View, assetId: string): AssetScreenProps | null {
  const asset = state.assets.find((a) => a.id === assetId);
  const position = samplePortfolio(state, today, lang).positions.find((p) => p.assetId === assetId);
  if (!asset || !position) return null;
  const { id, name, symbol, kind, provider, providerId, logoUrl, quoteCurrency, details } = asset;
  return {
    asset: { id, name, symbol, kind, provider, providerId, logoUrl, quoteCurrency, details: details ?? null },
    position: { ...position, weight: 1 },
    operations: sampleOperations(state, assetId),
    payments: paymentsOf(state, assetId),
    accounts: state.accounts.map(toAccountOption),
    baseCurrency: SAMPLE_CURRENCY,
  };
}

export const incomeProps = (state: DemoState): ComponentProps<typeof IncomeScreen> => ({
  payments: paymentsOf(state),
  assets: state.assets
    .filter((a) => paysIncome(a.kind))
    .map(({ id, name, kind, quoteCurrency }) => ({ id, name, kind, currency: quoteCurrency }))
    .sort((a, b) => a.name.localeCompare(b.name)),
  accounts: state.accounts.map(toAccountOption),
  baseCurrency: SAMPLE_CURRENCY,
  openAdd: false,
});

/** Los cobros van en `/app/inversiones/cobros`, donde iría una inversión. */
const INCOME_ID = INCOME_PATH.slice(INCOME_PATH.lastIndexOf("/") + 1);

export default function InvestmentsScreen({ state, view, id }: ScreenProps) {
  if (id === INCOME_ID) return <IncomeScreen {...incomeProps(state)} />;
  const detail = id === null ? null : assetProps(state, view, id);
  return detail ? <AssetScreen key={id} {...detail} /> : <PortfolioScreen {...portfolioProps(state, view)} />;
}

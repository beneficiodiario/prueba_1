import { SAMPLE_ASSETS, simulateHolding, type SampleAsset } from "@/components/marketing/invest-sample";
import { CHART_COLORS } from "@/components/charts/palette";
import type { DonutSegment } from "@/components/charts";
import { buildGoalViews, type GoalView } from "@/features/goals/calc";
import { ownShare } from "@/features/property/calc";
import type { TransactionDTO } from "@/features/transactions/types";
import { categoryName, findCategory } from "@/lib/categories";
import { addDays, addMonths, parseISODate, startOfMonth, type ISODate } from "@/lib/dates";
import type { AssetKind } from "@/lib/db/schema/investments";
import { i18nFor, type Lang, type Translate } from "@/lib/i18n";

/**
 * Datos inventados de la vista de ejemplo (`/app/ejemplo`). Se calculan al pintar y no se guardan:
 * ni los importes ni los precios son de nadie, ni salen del mercado. Los totales se suman aquí a
 * partir de las filas, para que lo que se lee cuadre.
 */

export const SAMPLE_CURRENCY = "EUR";

export interface SamplePosition {
  id: string;
  name: string;
  ticker: string;
  kind: AssetKind;
  valueCents: number;
  pnlCents: number;
  pnlRatio: number;
}

export interface SampleWallet {
  id: string;
  chain: string;
  label: string;
  symbol: string;
  amount: number;
  valueCents: number;
}

export interface SampleProperty {
  name: string;
  /** Del inmueble entero. */
  valueCents: number;
  pendingCents: number;
  ownershipPercent: number;
  /** Su parte del valor menos su parte de la deuda. */
  equityCents: number;
}

export interface SampleData {
  transactions: TransactionDTO[];
  incomeCents: number;
  expenseCents: number;
  categories: (DonutSegment & { icon: string })[];
  months: { label: string; incomeCents: number; expenseCents: number }[];
  positions: SamplePosition[];
  investmentsCents: number;
  pnlCents: number;
  pnlRatio: number;
  wallets: SampleWallet[];
  walletsCents: number;
  goals: GoalView[];
  property: SampleProperty;
}

type Entry = Pick<TransactionDTO, "kind" | "amountCents" | "categoryId" | "paymentMethod"> & { daysAgo: number; merchant: string };

const entries = (t: Translate): Entry[] => [
  { daysAgo: 0, kind: "expense", amountCents: 9_460, categoryId: "supermercado", paymentMethod: "card", merchant: t("Compra de la semana", "Weekly shop") },
  { daysAgo: 1, kind: "expense", amountCents: 4_680, categoryId: "restaurantes", paymentMethod: "card", merchant: t("Cena con amigos", "Dinner with friends") },
  { daysAgo: 3, kind: "expense", amountCents: 4_000, categoryId: "transporte", paymentMethod: "card", merchant: t("Abono transporte", "Travel pass") },
  { daysAgo: 5, kind: "expense", amountCents: 2_490, categoryId: "ocio", paymentMethod: "card", merchant: t("Cine", "Cinema") },
  { daysAgo: 8, kind: "expense", amountCents: 7_850, categoryId: "suministros", paymentMethod: "direct_debit", merchant: t("Factura de la luz", "Electricity bill") },
  { daysAgo: 12, kind: "expense", amountCents: 42_000, categoryId: "vivienda", paymentMethod: "transfer", merchant: t("Alquiler", "Rent") },
  { daysAgo: 12, kind: "income", amountCents: 168_000, categoryId: "nomina", paymentMethod: null, merchant: t("Nómina", "Salary") },
];

/** Los cinco meses anteriores; el actual sale de los movimientos. */
const PAST_MONTHS = [
  { incomeCents: 162_000, expenseCents: 84_300 },
  { incomeCents: 162_000, expenseCents: 101_800 },
  { incomeCents: 168_000, expenseCents: 78_600 },
  { incomeCents: 168_000, expenseCents: 92_400 },
  { incomeCents: 168_000, expenseCents: 81_200 },
];

const HOLDINGS: readonly { id: SampleAsset["id"]; kind: AssetKind; investedCents: number }[] = [
  { id: "world", kind: "etf", investedCents: 300_000 },
  { id: "btc", kind: "crypto", investedCents: 50_000 },
  { id: "eth", kind: "crypto", investedCents: 40_000 },
];

const WALLETS: readonly { id: string; asset: SampleAsset["id"]; chain: string; label: string; amount: number }[] = [
  { id: "ledger", asset: "btc", chain: "bitcoin", label: "Ledger", amount: 0.0125 },
  { id: "metamask", asset: "eth", chain: "ethereum", label: "MetaMask", amount: 0.2 },
];

/** Lo que se aparta cada mes para cada objetivo y desde hace cuántos meses. */
const GOALS: readonly { id: string; name: Record<Lang, string>; icon: string; targetCents: number; monthlyCents: number; months: number; dueInMonths: number | null }[] = [
  { id: "viaje", name: { es: "Viaje de verano", en: "Summer trip" }, icon: "plane", targetCents: 150_000, monthlyCents: 15_000, months: 6, dueInMonths: 5 },
  { id: "imprevistos", name: { es: "Imprevistos", en: "Emergency fund" }, icon: "shield", targetCents: 300_000, monthlyCents: 10_000, months: 12, dueInMonths: null },
  { id: "portatil", name: { es: "Portátil", en: "Laptop" }, icon: "laptop", targetCents: 80_000, monthlyCents: 10_000, months: 8, dueInMonths: null },
];

/** A medias con otra persona, que también paga la mitad de la hipoteca. */
const PROPERTY = { valueCents: 128_000_00, pendingCents: 46_000_00, ownershipPercent: 50 } as const;

const sampleAsset = (id: SampleAsset["id"]): SampleAsset => {
  const asset = SAMPLE_ASSETS.find((a) => a.id === id);
  if (!asset) throw new Error(`Activo de ejemplo desconocido: ${id}`);
  return asset;
};

const sum = <T>(list: readonly T[], value: (item: T) => number): number => list.reduce((total, item) => total + value(item), 0);

export function buildSample(today: ISODate, lang: Lang): SampleData {
  const { t, locale } = i18nFor(lang);

  // Todo cae en el mes en curso y nunca en el futuro, también el día 1.
  const monthStart = startOfMonth(today);
  const transactions = entries(t).map(({ daysAgo, ...entry }, i): TransactionDTO => {
    const date = addDays(today, -daysAgo);
    return { ...entry, id: `ejemplo-${i}`, date: date < monthStart ? monthStart : date, time: null, currency: SAMPLE_CURRENCY, note: null, taxCents: null, receiptId: null, accountId: null, createdBy: null, tagIds: [] };
  });
  const expenses = transactions.filter((tx) => tx.kind === "expense");
  const expenseCents = sum(expenses, (tx) => tx.amountCents);
  const incomeCents = sum(transactions, (tx) => tx.amountCents) - expenseCents;

  // Un gasto por categoría: cada fila es ya su total.
  const categories = [...expenses]
    .sort((a, b) => b.amountCents - a.amountCents)
    .map((tx) => {
      const category = findCategory(tx.categoryId);
      return { id: category.id, label: categoryName(category, lang), value: tx.amountCents, color: category.color, icon: category.icon };
    });

  const monthLabel = (monthsAgo: number) =>
    new Intl.DateTimeFormat(locale, { month: "short" }).format(parseISODate(addMonths(monthStart, -monthsAgo))).replace(".", "");
  const months = [...PAST_MONTHS, { incomeCents, expenseCents }].map((m, i) => ({ ...m, label: monthLabel(PAST_MONTHS.length - i) }));

  const positions = HOLDINGS.map(({ id, kind, investedCents }): SamplePosition => {
    const asset = sampleAsset(id);
    const { valueCents, gainCents, ratio } = simulateHolding(investedCents, asset);
    return { id, name: t(asset.name, asset.nameEn), ticker: asset.ticker, kind, valueCents, pnlCents: gainCents, pnlRatio: ratio };
  });
  const investmentsCents = sum(positions, (p) => p.valueCents);
  const pnlCents = sum(positions, (p) => p.pnlCents);

  const wallets = WALLETS.map(({ id, asset: assetId, chain, label, amount }): SampleWallet => {
    const asset = sampleAsset(assetId);
    return { id, chain, label, symbol: asset.ticker, amount, valueCents: Math.round(amount * asset.nowPriceCents) };
  });

  const goals = buildGoalViews(
    GOALS.map(({ id, name, icon, targetCents, monthlyCents, months: count, dueInMonths }, i) => ({
      id,
      userId: "",
      name: name[lang],
      icon,
      color: CHART_COLORS[i],
      targetCents,
      currency: SAMPLE_CURRENCY,
      deadline: dueInMonths === null ? null : addMonths(today, dueInMonths),
      accountId: null,
      contributions: Array.from({ length: count }, (_, n) => ({ id: `${id}-${n}`, amountCents: monthlyCents, date: addMonths(today, n + 1 - count), note: null, createdAt: n })),
      archived: null,
      celebratedAt: 0,
      createdAt: i,
      updatedAt: i,
    })),
    { accounts: [], transactions: [], transfers: [] },
    today,
  );

  return {
    transactions,
    incomeCents,
    expenseCents,
    categories,
    months,
    positions,
    investmentsCents,
    pnlCents,
    pnlRatio: pnlCents / (investmentsCents - pnlCents),
    wallets,
    walletsCents: sum(wallets, (w) => w.valueCents),
    goals,
    property: {
      ...PROPERTY,
      name: t("Piso en la playa", "Beach flat"),
      equityCents: ownShare(PROPERTY.valueCents, PROPERTY.ownershipPercent) - ownShare(PROPERTY.pendingCents, PROPERTY.ownershipPercent),
    },
  };
}

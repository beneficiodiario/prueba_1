import { CHART_COLORS } from "@/components/charts/palette";
import { SAMPLE_ASSETS } from "@/components/marketing/invest-sample";
import { OWNER, groupBalance } from "@/features/accounts/shares";
import { monthlyEquivalent, occurrenceTxId, recurringKind } from "@/features/recurring/calc";
import { datesFrom, maxDate } from "@/features/recurring/schedule";
import { equalShares } from "@/features/splits/calc";
import { sortTransactions } from "@/features/transactions/filter";
import { addDays, addMonths, daysBetween, startOfMonth, type ISODate } from "@/lib/dates";
import type {
  AccountMember,
  AccountSplit,
  Asset,
  Budget,
  DividendPayment,
  InvestmentOp,
  MoneyAccount,
  MoneyTransfer,
  Property,
  RecurringEntry,
  RecurringExpense,
  RecurringFrequency,
  RecurringKind,
  SavingsGoal,
  SplitExpense,
  Tag,
  Transaction,
} from "@/lib/db/schema";
import { translator, type Lang } from "@/lib/i18n";
import { toCents } from "@/lib/money";

/**
 * Las cuentas de una persona inventada, con las mismas filas que guardaría la aplicación: de aquí salen
 * la vista de ejemplo y la demo. No son de nadie, los precios no salen de ningún mercado y nada se guarda.
 *
 * Todo depende solo del día y del idioma, con las fechas contadas desde hoy para que no envejezcan. Los
 * ids no cambian con el idioma, así que las dos versiones son la misma con otros textos.
 */

export const SAMPLE_CURRENCY = "EUR";

/** Meses con movimientos, contando el que corre. */
export const SAMPLE_MONTHS = 6;

export interface SampleWallet {
  id: string;
  chain: string;
  label: string;
  source: string;
  address: string;
  /** Activo de la cartera con el que comparte precio. */
  assetId: string;
  symbol: string;
  amount: number;
}

/** Precio inventado de un activo, mes a mes: el último es el de hoy. */
export interface SamplePrice {
  date: ISODate;
  price: number;
}

export interface SampleBook {
  transactions: Transaction[];
  transfers: MoneyTransfer[];
  accounts: MoneyAccount[];
  members: AccountMember[];
  accountSplits: AccountSplit[];
  tags: Tag[];
  budgets: Budget[];
  recurring: RecurringExpense[];
  goals: SavingsGoal[];
  properties: Property[];
  splits: SplitExpense[];
  assets: Asset[];
  ops: InvestmentOp[];
  payments: DividendPayment[];
  prices: Record<string, SamplePrice[]>;
  wallets: SampleWallet[];
}

type Words = readonly [es: string, en: string];

/** Quien no ha iniciado sesión no tiene id. */
const NOBODY = "";
const PARTNER = "alex";

// ───────────────────────── Cuentas ─────────────────────────

const ACCOUNTS: readonly { id: string; name: Words; kind: MoneyAccount["kind"]; openingCents: number; color: number }[] = [
  { id: "nomina", name: ["Cuenta nómina", "Current account"], kind: "bank", openingCents: 640_00, color: 0 },
  { id: "casa", name: ["Casa", "Home"], kind: "bank", openingCents: 2_900_00, color: 4 },
  { id: "ahorro", name: ["Ahorro", "Savings"], kind: "savings", openingCents: 600_00, color: 2 },
  { id: "efectivo", name: ["Efectivo", "Cash"], kind: "cash", openingCents: 45_00, color: 3 },
];

/** Traspasos de cada mes, desde la cuenta de la nómina. */
const TRANSFERS: readonly { id: string; to: string; cents: number; note: Words }[] = [
  { id: "casa", to: "casa", cents: 1_100_00, note: ["Gastos de casa", "Household costs"] },
  { id: "ahorro", to: "ahorro", cents: 100_00, note: ["Ahorro del mes", "This month's savings"] },
  { id: "cajero", to: "efectivo", cents: 40_00, note: ["Cajero", "Cash machine"] },
];

const TAGS: readonly { id: string; name: Words; color: number }[] = [
  { id: "casa", name: ["Casa", "Home"], color: 4 },
  { id: "amigos", name: ["Con amigos", "With friends"], color: 3 },
  { id: "viaje", name: ["Escapada", "Getaway"], color: 0 },
];

const BUDGETS: readonly { categoryId: string; cents: number }[] = [
  { categoryId: "supermercado", cents: 320_00 },
  { categoryId: "restaurantes", cents: 120_00 },
  { categoryId: "ocio", cents: 60_00 },
];

// ───────────────────────── Movimientos ─────────────────────────

interface Spending {
  id: string;
  name: Words;
  categoryId: string;
  accountId: string;
  tagId?: string;
  /** Lo apuntó la otra persona de la cuenta compartida. */
  byPartner?: true;
  method?: Transaction["paymentMethod"];
}

/** Lo del mes en curso, contado hacia atrás. Lo que no quepa en el mes no sale, salvo lo imprescindible. */
const THIS_MONTH: readonly (Spending & { daysAgo: number; cents: number; always?: true })[] = [
  { id: "compra", daysAgo: 0, cents: 94_60, always: true, name: ["Compra de la semana", "Weekly shop"], categoryId: "supermercado", accountId: "casa", tagId: "casa" },
  { id: "cena", daysAgo: 1, cents: 46_80, always: true, name: ["Cena con amigos", "Dinner with friends"], categoryId: "restaurantes", accountId: "nomina", tagId: "amigos" },
  { id: "abono", daysAgo: 3, cents: 40_00, always: true, name: ["Abono transporte", "Travel pass"], categoryId: "transporte", accountId: "nomina" },
  { id: "cine", daysAgo: 5, cents: 24_90, always: true, name: ["Cine", "Cinema"], categoryId: "ocio", accountId: "nomina", tagId: "amigos" },
  { id: "mercado", daysAgo: 6, cents: 58_40, name: ["Mercado", "Food market"], categoryId: "supermercado", accountId: "casa", tagId: "casa", byPartner: true },
  { id: "farmacia", daysAgo: 9, cents: 12_60, name: ["Farmacia", "Pharmacy"], categoryId: "salud", accountId: "efectivo", method: "cash" },
  { id: "pan", daysAgo: 13, cents: 17_30, name: ["Panadería", "Bakery"], categoryId: "supermercado", accountId: "casa", tagId: "casa" },
  { id: "zapatillas", daysAgo: 17, cents: 59_95, name: ["Zapatillas", "Trainers"], categoryId: "compras", accountId: "nomina" },
  { id: "menu", daysAgo: 21, cents: 14_50, name: ["Menú del día", "Set lunch"], categoryId: "restaurantes", accountId: "nomina" },
];

/** Lo de los meses anteriores: el importe de cada uno, del más reciente al más antiguo (0 = ese mes no hubo). */
const EARLIER: readonly (Spending & { day: number; cents: readonly number[] })[] = [
  { id: "compra-a", day: 4, cents: [88_30, 91_20, 79_90, 94_50, 86_10], name: ["Compra de la semana", "Weekly shop"], categoryId: "supermercado", accountId: "casa", tagId: "casa" },
  { id: "menu", day: 6, cents: [14_50, 13_90, 0, 14_50, 12_90], name: ["Menú del día", "Set lunch"], categoryId: "restaurantes", accountId: "nomina" },
  { id: "farmacia", day: 9, cents: [12_35, 0, 21_80, 8_90, 15_60], name: ["Farmacia", "Pharmacy"], categoryId: "salud", accountId: "efectivo", method: "cash" },
  { id: "mercado", day: 12, cents: [62_40, 0, 71_30, 64_80, 0], name: ["Mercado", "Food market"], categoryId: "supermercado", accountId: "casa", tagId: "casa", byPartner: true },
  { id: "abono", day: 14, cents: [40_00, 40_00, 40_00, 40_00, 40_00], name: ["Abono transporte", "Travel pass"], categoryId: "transporte", accountId: "nomina" },
  { id: "ocio", day: 16, cents: [24_90, 35_00, 0, 19_00, 42_00], name: ["Concierto", "Concert"], categoryId: "ocio", accountId: "nomina", tagId: "amigos" },
  { id: "compra-b", day: 19, cents: [73_20, 84_60, 90_10, 77_40, 81_90], name: ["Compra de la semana", "Weekly shop"], categoryId: "supermercado", accountId: "casa", tagId: "casa" },
  { id: "cena", day: 20, cents: [39_40, 0, 52_60, 29_80, 44_70], name: ["Cena fuera", "Dinner out"], categoryId: "restaurantes", accountId: "nomina", tagId: "amigos" },
  { id: "agua", day: 22, cents: [0, 41_20, 0, 39_80, 0], name: ["Recibo del agua", "Water bill"], categoryId: "suministros", accountId: "casa", tagId: "casa", byPartner: true, method: "direct_debit" },
  { id: "ropa", day: 23, cents: [0, 69_95, 0, 124_90, 0], name: ["Ropa", "Clothes"], categoryId: "compras", accountId: "nomina" },
  { id: "cafe", day: 27, cents: [14_20, 0, 16_40, 12_60, 0], name: ["Cafés", "Coffees"], categoryId: "restaurantes", accountId: "efectivo", method: "cash" },
];

/** Se paga cada mes, pero nadie lo ha apuntado como recurrente: es lo que la aplicación propone añadir. */
const UNNOTICED: Spending & { cents: number } = { id: "revista", cents: 4_99, name: ["Revista digital", "Online magazine"], categoryId: "suscripciones", accountId: "nomina" };

// ───────────────────────── Recurrentes ─────────────────────────

interface Repeat {
  id: string;
  name: Words;
  kind: RecurringKind;
  cents: number;
  /** Día del mes. Los de `dueIn` lo sacan de su próxima fecha. */
  day?: number;
  /** Días que faltan para la próxima vez. */
  dueIn?: number;
  accountId: string;
  mode: "auto" | "ask";
  tagId?: string;
  frequency?: RecurringFrequency;
  /** Lo que costó los meses anteriores, si cambia. Del más reciente al más antiguo. */
  earlier?: readonly number[];
  /** `months`: los que llevaba pagándose antes de los que se enseñan. */
  debt?: { pendingCents: number; annualRate: number; months: number };
}

const RECURRING: readonly Repeat[] = [
  { id: "nomina", name: ["Nómina", "Salary"], kind: "salary", cents: 2_150_00, day: 1, accountId: "nomina", mode: "auto" },
  { id: "alquiler", name: ["Alquiler", "Rent"], kind: "rent", cents: 560_00, day: 1, accountId: "casa", mode: "auto", tagId: "casa" },
  { id: "hipoteca", name: ["Hipoteca del piso", "Flat mortgage"], kind: "mortgage", cents: 412_00, day: 5, accountId: "casa", mode: "auto", debt: { pendingCents: 46_000_00, annualRate: 0.024, months: 56 } },
  { id: "luz", name: ["Factura de la luz", "Electricity bill"], kind: "utility", cents: 78_50, day: 12, accountId: "casa", mode: "auto", tagId: "casa", earlier: [74_20, 81_10, 69_30, 72_80, 85_40] },
  { id: "fibra", name: ["Fibra y móvil", "Broadband and mobile"], kind: "utility", cents: 39_90, day: 8, accountId: "nomina", mode: "auto" },
  { id: "musica", name: ["Música en streaming", "Music streaming"], kind: "subscription", cents: 10_99, day: 16, accountId: "nomina", mode: "auto" },
  { id: "coche", name: ["Préstamo del coche", "Car loan"], kind: "loan", cents: 145_00, day: 20, accountId: "nomina", mode: "auto", debt: { pendingCents: 2_480_00, annualRate: 0.059, months: 24 } },
  // Le toca hoy y espera a que se confirme.
  { id: "gimnasio", name: ["Gimnasio", "Gym"], kind: "subscription", cents: 29_90, dueIn: 0, accountId: "nomina", mode: "ask" },
  { id: "seguro", name: ["Seguro del coche", "Car insurance"], kind: "insurance", cents: 312_00, dueIn: 38, accountId: "nomina", mode: "auto", frequency: { unit: "month", every: 12 } },
];

// ───────────────────────── Objetivos, inmueble y gastos divididos ─────────────────────────

/** Los que no van con una cuenta se llenan a mano: cuánto cada mes y desde hace cuántos. */
const GOALS: readonly { id: string; name: Words; icon: string; targetCents: number; monthlyCents: number; months: number; accountId?: string; dueInMonths?: number }[] = [
  { id: "viaje", name: ["Viaje de verano", "Summer trip"], icon: "plane", targetCents: 1_500_00, monthlyCents: 150_00, months: 6, dueInMonths: 5 },
  { id: "imprevistos", name: ["Imprevistos", "Emergency fund"], icon: "shield", targetCents: 3_000_00, monthlyCents: 0, months: 0, accountId: "ahorro" },
  { id: "portatil", name: ["Portátil", "Laptop"], icon: "laptop", targetCents: 800_00, monthlyCents: 100_00, months: 8 },
];

/** A medias con la otra persona de la cuenta de casa, que también paga la mitad de la hipoteca. */
const PROPERTY = { name: ["Piso en la playa", "Beach flat"], purchaseCents: 118_000_00, costsCents: 11_800_00, valueCents: 128_000_00, ownershipPercent: 50 } as const satisfies Record<string, unknown>;

// ───────────────────────── Inversiones ─────────────────────────

const INVESTED: readonly { id: "world" | "btc" | "eth"; kind: Asset["kind"]; buys: readonly { monthsAgo: number; cents: number }[] }[] = [
  { id: "world", kind: "etf", buys: [11, 9, 7, 5, 3, 1].map((monthsAgo) => ({ monthsAgo, cents: 500_00 })) },
  { id: "btc", kind: "crypto", buys: [{ monthsAgo: 11, cents: 250_00 }, { monthsAgo: 4, cents: 250_00 }] },
  { id: "eth", kind: "crypto", buys: [{ monthsAgo: 9, cents: 400_00 }] },
];

/** Empresa que no existe: ninguna de verdad ha pagado estos dividendos. */
const STOCK = {
  id: "energia",
  name: ["Energía Ejemplo", "Sample Energy"],
  symbol: "EJMP",
  units: 60,
  /** Precio de los últimos doce meses, como los de `SAMPLE_ASSETS`. */
  path: [11.8, 11.95, 12.3, 12.1, 11.7, 11.9, 12.4, 12.75, 12.55, 12.3, 12.6, 12.85],
  /** Dividendo por acción y cuántos días hace que se cobró. */
  dividends: [{ daysAgo: 78, perShare: 0.36 }, { daysAgo: 260, perShare: 0.32 }],
} as const;

const DEPOSIT = { id: "deposito", name: ["Depósito a 12 meses", "12-month deposit"], nominal: 2_000, annualRate: 0.026, openedMonthsAgo: 5 } as const;

/** Retención en España de dividendos e intereses. */
const WITHHOLDING = 0.19;

const WALLETS: readonly Omit<SampleWallet, "symbol">[] = [
  { id: "ledger", assetId: "btc", chain: "bitcoin", label: "Ledger", source: "ledger", address: "bc1q-ejemplo-inventado-000000000000", amount: 0.0125 },
  { id: "metamask", assetId: "eth", chain: "ethereum", label: "MetaMask", source: "metamask", address: "0x-ejemplo-inventado-00000000000000", amount: 0.2 },
];

// ───────────────────────── Montaje ─────────────────────────

/** Orden dentro del día: lo que va antes en las listas de arriba es lo último que se apuntó. */
const stamp = (date: ISODate, order: number): number => Date.parse(`${date}T10:00:00Z`) - order * 60_000;

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

export function buildSampleBook(today: ISODate, lang: Lang): SampleBook {
  const t = translator(lang);
  const say = ([es, en]: Words) => t(es, en);
  const thisMonth = startOfMonth(today);
  const history = addMonths(thisMonth, 1 - SAMPLE_MONTHS);
  const opened = stamp(history, 0);
  const member = `acceso-${PARTNER}`;

  const transactions: Transaction[] = [];
  const write = (id: string, date: ISODate, amountCents: number, { name, categoryId, accountId, tagId, byPartner, method = "card" }: Spending, extra: Partial<Transaction> = {}) => {
    const at = stamp(date, transactions.length);
    transactions.push({
      id,
      userId: NOBODY,
      kind: "expense",
      amountCents,
      currency: SAMPLE_CURRENCY,
      date,
      time: null,
      categoryId,
      merchant: say(name),
      note: null,
      paymentMethod: method,
      taxCents: null,
      receiptId: null,
      accountId,
      ...(byPartner ? { createdBy: member } : {}),
      ...(tagId ? { tagIds: [tagId] } : {}),
      createdAt: at,
      updatedAt: at,
      ...extra,
    });
  };

  // ── Gastos del día a día ──
  const inMonth = (daysAgo: number): ISODate => maxDate(addDays(today, -daysAgo), thisMonth);
  for (const { daysAgo, cents, always, ...spending } of THIS_MONTH) {
    if (always || addDays(today, -daysAgo) >= thisMonth) write(`mes-${spending.id}`, inMonth(daysAgo), cents, spending);
  }
  for (const { day, cents, ...spending } of EARLIER) {
    cents.forEach((amount, i) => {
      if (amount > 0) write(`antes-${spending.id}-${i + 1}`, addDays(addMonths(thisMonth, -(i + 1)), day - 1), amount, spending);
    });
  }
  for (let n = 1; n < SAMPLE_MONTHS; n++) write(`antes-${UNNOTICED.id}-${n}`, addMonths(today, -n), UNNOTICED.cents, UNNOTICED);

  // ── Recurrentes, con lo que ya han apuntado ──
  const recurring = RECURRING.map((item, order): RecurringExpense => {
    const { flow, label, categoryId } = recurringKind(item.kind);
    const next = item.dueIn === undefined ? null : addDays(today, item.dueIn);
    const chargeDay = item.day ?? Number((next ?? today).slice(8));
    const frequency = item.frequency;
    const startDate = next ? addMonths(next, -12) : addMonths(history, -(item.debt?.months ?? 0));
    const schedule = { chargeDay, startDate, endDate: null, frequency, since: history };
    const until = item.mode === "ask" ? addDays(today, -1) : today;

    const dates: ISODate[] = [];
    for (const date of datesFrom(schedule, history)) {
      if (date > until) break;
      dates.push(date);
    }
    let pendingCents = item.debt?.pendingCents ?? 0;
    const log = dates.toReversed().map((date): RecurringEntry => {
      const monthsAgo = Number(thisMonth.slice(0, 4)) * 12 + Number(thisMonth.slice(5, 7)) - (Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)));
      const amountCents = (monthsAgo > 0 && item.earlier?.[monthsAgo - 1]) || item.cents;
      write(occurrenceTxId(item.id, date), date, amountCents, { id: item.id, name: item.name, categoryId, accountId: item.accountId, tagId: item.tagId }, {
        kind: flow,
        note:
          flow === "income"
            ? t(`Ingreso recurrente (${label.es.toLowerCase()})`, `Recurring income (${label.en.toLowerCase()})`)
            : t(`Cargo recurrente (${label.es.toLowerCase()})`, `Recurring payment (${label.en.toLowerCase()})`),
        paymentMethod: flow === "income" ? null : "direct_debit",
      });
      const entry: RecurringEntry = { date, status: "posted", amountCents, ...(item.mode === "auto" ? { auto: true } : {}) };
      if (!item.debt) return entry;
      // Hacia atrás desde lo que se debe hoy: antes de esta cuota se debía lo de después más la cuota, sin sus intereses.
      const before = Math.round((pendingCents + amountCents) / (1 + item.debt.annualRate / 12));
      const principalCents = before - pendingCents;
      pendingCents = before;
      return { ...entry, principalCents };
    });

    return {
      id: item.id,
      userId: NOBODY,
      name: say(item.name),
      kind: item.kind,
      monthlyCents: frequency ? monthlyEquivalent(item.cents, frequency) : item.cents,
      ...(frequency ? { amountCents: item.cents, frequency } : {}),
      currency: SAMPLE_CURRENCY,
      chargeDay,
      startDate,
      endDate: null,
      pendingCents: item.debt?.pendingCents ?? null,
      annualRate: item.debt?.annualRate ?? null,
      categoryId,
      accountId: item.accountId,
      note: null,
      lastPaidMonth: null,
      mode: item.mode,
      ...(item.mode === "auto" ? { autoFrom: history } : {}),
      since: history,
      pausedOn: null,
      log: log.reverse(),
      createdAt: opened + order,
      updatedAt: opened + order,
    };
  });

  // ── Gastos divididos: uno sin cobrar y otro a medio cobrar ──
  const friends = { sam: "Sam", noa: "Noa", alex: "Alex" };
  const divide = (
    id: string,
    { expenseTxId, title, totalCents, date, categoryId }: { expenseTxId: string; title: Words; totalCents: number; date: ISODate; categoryId: string },
    people: readonly { id: keyof typeof friends; paidOn?: ISODate }[],
  ): SplitExpense => {
    const shares = equalShares(totalCents, people.length + 1);
    const at = stamp(date, 0);
    return {
      id,
      userId: NOBODY,
      title: say(title),
      totalCents,
      currency: SAMPLE_CURRENCY,
      date,
      mode: "equal",
      participants: [
        { id: "me", name: t("Yo", "Me"), shareCents: shares[0], isMe: true, paid: true, paidAt: null, paymentTxId: null, claim: null },
        ...people.map((person, i) => {
          const paymentTxId = person.paidOn ? `${id}-${person.id}` : null;
          if (person.paidOn && paymentTxId) {
            write(paymentTxId, person.paidOn, shares[i + 1], { id: paymentTxId, name: [friends[person.id], friends[person.id]], categoryId: "reembolsos", accountId: "nomina" }, {
              kind: "income",
              note: t(`Su parte de ${title[0]}`, `Their share of ${title[1]}`),
              paymentMethod: null,
            });
          }
          return { id: person.id, name: friends[person.id], shareCents: shares[i + 1], isMe: false, paid: Boolean(person.paidOn), paidAt: person.paidOn ? stamp(person.paidOn, 0) : null, paymentTxId, claim: null };
        }),
      ],
      note: null,
      categoryId,
      accountId: "nomina",
      expenseTxId,
      link: null,
      createdAt: at,
      updatedAt: at,
    };
  };
  const cottageDate = addDays(thisMonth, -12);
  const cottage: Words = ["Casa rural", "Weekend cottage"];
  write("escapada", cottageDate, 240_00, { id: "escapada", name: cottage, categoryId: "viajes", accountId: "nomina", tagId: "viaje" });
  const dinner = THIS_MONTH[1];
  const splits = [
    divide("cena", { expenseTxId: `mes-${dinner.id}`, title: dinner.name, totalCents: dinner.cents, date: inMonth(dinner.daysAgo), categoryId: dinner.categoryId }, [{ id: "sam" }, { id: "noa" }]),
    divide("casa-rural", { expenseTxId: "escapada", title: cottage, totalCents: 240_00, date: cottageDate, categoryId: "viajes" }, [
      { id: "alex", paidOn: addDays(cottageDate, 2) },
      { id: "sam", paidOn: addDays(cottageDate, 5) },
      { id: "noa" },
    ]),
  ];

  // ── Inversiones ──
  const months = Array.from({ length: 12 }, (_, i) => addMonths(today, i - 11));
  const prices: Record<string, SamplePrice[]> = { [STOCK.id]: months.map((date, i) => ({ date, price: STOCK.path[i] })) };
  const assets: Asset[] = [];
  const ops: InvestmentOp[] = [];
  const own = (asset: Pick<Asset, "id" | "kind" | "provider" | "symbol" | "name"> & Partial<Asset>) =>
    assets.push({ userId: NOBODY, providerId: `ejemplo-${asset.id}`, quoteCurrency: SAMPLE_CURRENCY, manualPrice: null, logoUrl: null, details: null, createdAt: opened + assets.length, ...asset });
  const buy = (assetId: string, date: ISODate, amountCents: number, units: number, unitPrice: number) =>
    ops.push({ id: `${assetId}-${date}`, userId: NOBODY, assetId, side: "buy", date, amountCents, currency: SAMPLE_CURRENCY, units, unitPrice, fxRate: 1, feeCents: 0, baseCurrency: SAMPLE_CURRENCY, baseAmountCents: amountCents, note: null, createdAt: stamp(date, 0) });

  for (const { id, kind, buys } of INVESTED) {
    const sample = SAMPLE_ASSETS.find((a) => a.id === id);
    if (!sample) throw new Error(`Activo de ejemplo desconocido: ${id}`);
    prices[id] = months.map((date, i) => ({ date, price: round((sample.buyPriceCents * sample.path[i]) / 100, 4) }));
    own({ id, kind, provider: kind === "crypto" ? "coingecko" : "yahoo", symbol: sample.ticker, name: t(sample.name, sample.nameEn) });
    for (const { monthsAgo, cents } of buys) {
      const { date, price } = prices[id][11 - monthsAgo];
      buy(id, date, cents, round(cents / 100 / price, 8), price);
    }
  }
  own({ id: STOCK.id, kind: "stock", provider: "yahoo", symbol: STOCK.symbol, name: say(STOCK.name) });
  buy(STOCK.id, months[0], toCents(STOCK.units * STOCK.path[0]), STOCK.units, STOCK.path[0]);

  const depositDate = addMonths(today, -DEPOSIT.openedMonthsAgo);
  own({
    id: DEPOSIT.id,
    kind: "fixed",
    provider: "manual",
    symbol: "",
    name: say(DEPOSIT.name),
    manualPrice: 1,
    details: { kind: "fixed", type: "deposit", annualRate: DEPOSIT.annualRate, maturityDate: addMonths(depositDate, 12), payout: "quarter" },
  });
  buy(DEPOSIT.id, depositDate, toCents(DEPOSIT.nominal), DEPOSIT.nominal, 1);

  // ── Cobros: los de estos meses están también en Movimientos ──
  const payments: DividendPayment[] = [];
  const collect = (assetId: string, type: DividendPayment["type"], date: ISODate, grossCents: number, name: Words) => {
    const id = `${assetId}-${payments.length + 1}`;
    const spainTaxCents = Math.round(grossCents * WITHHOLDING);
    const receivedCents = grossCents - spainTaxCents;
    const recorded = date >= history;
    const transactionId = recorded ? `cobro-${id}` : null;
    if (transactionId) {
      write(transactionId, date, receivedCents, { id, name, categoryId: "rendimientos", accountId: "nomina" }, {
        kind: "income",
        note: type === "dividend" ? t("Dividendo", "Dividend") : t("Intereses", "Interest"),
        paymentMethod: null,
      });
    }
    const at = stamp(date, 0);
    payments.push({ id, userId: NOBODY, assetId, type, date, grossCents, originTaxCents: 0, spainTaxCents, currency: SAMPLE_CURRENCY, baseCurrency: SAMPLE_CURRENCY, baseRate: 1, accountId: recorded ? "nomina" : null, transactionId, receivedCents: recorded ? receivedCents : null, note: null, createdAt: at, updatedAt: at });
  };
  for (const { daysAgo, perShare } of STOCK.dividends) collect(STOCK.id, "dividend", addDays(today, -daysAgo), toCents(STOCK.units * perShare), STOCK.name);
  collect(DEPOSIT.id, "interest", addMonths(depositDate, 3), toCents((DEPOSIT.nominal * DEPOSIT.annualRate) / 4), DEPOSIT.name);

  // ── La cuenta compartida: a medias, y con lo de los meses anteriores ya pagado ──
  const shares = [{ from: history, shares: { [member]: 5_000 } }];
  const since = addMonths(thisMonth, -2);
  const settledOn = addDays(thisMonth, -1);
  const shared = transactions.filter((tx) => tx.accountId === "casa" && tx.date <= settledOn);
  const settlements = groupBalance({ since, periods: shares, settlements: [] }, shared, [OWNER, member], today).debts.map(({ fromId, toId, amountCents }, i) => ({
    id: `pago-${i + 1}`,
    fromId: fromId === OWNER ? null : fromId,
    toId: toId === OWNER ? null : toId,
    amountCents,
    date: settledOn,
    since,
    createdBy: null,
    createdAt: stamp(settledOn, 0),
  }));

  return {
    transactions: sortTransactions(transactions),
    transfers: Array.from({ length: SAMPLE_MONTHS }, (_, n) => addMonths(today, -n)).flatMap((date, n) =>
      TRANSFERS.map(({ id, to, cents, note }, order): MoneyTransfer => {
        const at = stamp(date, 100 + order);
        return { id: `traspaso-${id}-${n}`, userId: NOBODY, fromAccountId: "nomina", toAccountId: to, amountCents: cents, currency: SAMPLE_CURRENCY, receivedCents: cents, receivedCurrency: SAMPLE_CURRENCY, date, note: say(note), createdAt: at, updatedAt: at };
      }),
    ),
    accounts: ACCOUNTS.map(({ id, name, kind, openingCents, color }, i) => ({ id, userId: NOBODY, name: say(name), kind, currency: SAMPLE_CURRENCY, openingCents, color: CHART_COLORS[color], isDefault: i === 0, createdAt: opened + i, updatedAt: opened + i })),
    members: [{ id: member, userId: NOBODY, accountId: "casa", memberId: PARTNER, name: friends.alex, permission: "add", shareBps: 5_000, createdAt: opened }],
    accountSplits: [{ id: "casa", userId: NOBODY, since, periods: shares, settlements, createdAt: opened, updatedAt: opened }],
    tags: TAGS.map(({ id, name, color }, i) => ({ id, userId: NOBODY, name: say(name), color: CHART_COLORS[color], createdAt: opened + i, updatedAt: opened + i })),
    budgets: BUDGETS.map(({ categoryId, cents }) => ({ id: categoryId, userId: NOBODY, categoryId, monthlyLimitCents: cents, currency: SAMPLE_CURRENCY, createdAt: opened, updatedAt: opened })),
    recurring,
    goals: GOALS.map(({ id, name, icon, targetCents, monthlyCents, months: count, accountId = null, dueInMonths }, i) => ({
      id,
      userId: NOBODY,
      name: say(name),
      icon,
      color: CHART_COLORS[i],
      targetCents,
      currency: SAMPLE_CURRENCY,
      deadline: dueInMonths === undefined ? null : addMonths(today, dueInMonths),
      accountId,
      contributions: Array.from({ length: count }, (_, n) => ({ id: `${id}-${n}`, amountCents: monthlyCents, date: addMonths(today, n + 1 - count), note: null, createdAt: opened + n })),
      archived: null,
      celebratedAt: opened,
      createdAt: opened + i,
      updatedAt: opened + i,
    })),
    properties: [
      {
        id: "playa",
        userId: NOBODY,
        name: say(PROPERTY.name),
        kind: "second",
        region: null,
        currency: SAMPLE_CURRENCY,
        purchaseCents: PROPERTY.purchaseCents,
        purchaseCostsCents: PROPERTY.costsCents,
        purchaseDate: addMonths(today, -62),
        ownershipPercent: PROPERTY.ownershipPercent,
        autoValue: false,
        valuations: [
          { date: addMonths(today, -26), cents: 123_000_00 },
          { date: addMonths(today, -2), cents: PROPERTY.valueCents },
        ],
        debt: { type: "recurring", recurringId: "hipoteca", shared: true },
        rental: null,
        createdAt: opened,
        updatedAt: opened,
      },
    ],
    splits,
    assets,
    ops,
    payments,
    prices,
    wallets: WALLETS.map((wallet) => ({ ...wallet, symbol: assets.find((a) => a.id === wallet.assetId)?.symbol ?? "" })),
  };
}

/** Precio inventado de un día: entre dos meses, en línea recta. */
export function samplePriceOn(prices: readonly SamplePrice[], date: ISODate): number {
  const next = prices.findIndex((p) => p.date > date);
  if (next === 0) return prices[0].price;
  if (next === -1) return prices[prices.length - 1].price;
  const [from, to] = [prices[next - 1], prices[next]];
  return from.price + ((to.price - from.price) * daysBetween(from.date, date)) / daysBetween(from.date, to.date);
}

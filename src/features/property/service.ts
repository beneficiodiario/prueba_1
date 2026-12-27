import "server-only";
import { z } from "zod";
import { createFxConverter } from "@/features/transactions/queries";
import { newId, tables, withUserLock } from "@/lib/db";
import type { Property, PropertyRental, PropertyValuation, RecurringExpense, RecurringKind } from "@/lib/db/schema";
import { formatDate, isISODate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLocale, tr } from "@/server/i18n";
import { buildPropertyView, indexRegion, isLinkable, type PropertyView } from "./calc";
import { getHousePriceIndexes } from "./house-price-index";
import { findRegion } from "./regions";

/**
 * Inmuebles. Todo lo que escribe va bajo el cerrojo de herramientas, el mismo con el que se apunta un
 * cargo recurrente: cada cambio parte de la fila entera y no puede pisar otro a medias.
 */

const MAX_PROPERTIES = 100;
const MAX_VALUATIONS = 200;
const MAX_CENTS = 1_000_000_000_00;
const OLDEST_DATE = "1900-01-01";
const CURRENCY_CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);

const missingProperty = () => new ApiError(404, tr("Ese inmueble ya no existe.", "That property no longer exists."));
const fieldError = (field: string, message: string) => new ApiError(400, message, { [field]: message });

const isoDate = z.string().refine((v) => isISODate(v) && v >= OLDEST_DATE, { error: () => tr("La fecha no es válida.", "That date isn't valid.") });
const pastDate = isoDate.refine((v) => v <= todayISO(), { error: () => tr("La fecha no puede ser futura.", "The date can't be in the future.") });
const tooLarge = { error: () => tr("El importe es demasiado grande.", "That amount is too large.") };
const amount = z.number({ error: () => tr("Introduce un importe.", "Enter an amount.") }).int().min(0, { error: () => tr("El importe no es válido.", "That amount isn't valid.") }).max(MAX_CENTS, tooLarge);
const positiveAmount = amount.positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") });

const propertySchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(60, { error: () => tr("Máximo 60 caracteres.", "60 characters maximum.") }),
  kind: z.enum(["home", "rental", "second", "commercial", "garage", "land"]),
  region: z.string().refine((v) => findRegion(v) !== null, { error: () => tr("Elige una comunidad de la lista.", "Choose a region from the list.") }).nullable().default(null),
  /** Solo se tiene en cuenta al crearlo. */
  currency: z.string().refine((v) => CURRENCY_CODES.includes(v), { error: () => tr("Moneda no válida.", "That currency isn't valid.") }),
  purchaseCents: positiveAmount,
  purchaseCostsCents: amount.default(0),
  purchaseDate: pastDate,
  ownershipPercent: z
    .number({ error: () => tr("Escribe un porcentaje entre 0 y 100.", "Enter a percentage between 0 and 100.") })
    .positive({ error: () => tr("Tiene que ser mayor que 0.", "It must be greater than 0.") })
    .max(100, { error: () => tr("No puede pasar de 100.", "It can't be more than 100.") }),
  /** Lo que cree que vale hoy. Solo al crearlo; después se cambia en sus valoraciones. */
  currentCents: positiveAmount.nullish(),
});

const valuationSchema = z.object({ date: pastDate, cents: positiveAmount });

const debtSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("recurring"), shared: z.boolean().default(false), recurringId: z.string().trim().min(1, { error: () => tr("Elige la hipoteca.", "Choose the mortgage.") }).max(64) }),
    z.object({
      type: z.literal("loan"),
      shared: z.boolean().default(false),
      pendingCents: positiveAmount,
      asOf: pastDate,
      monthlyCents: positiveAmount.nullable().default(null),
      annualRate: z
        .number({ error: () => tr("Escribe el interés como número, p. ej. 2,5", "Enter the interest rate as a number, e.g. 2.5") })
        .min(0, { error: () => tr("El interés no puede ser negativo.", "The interest rate can't be negative.") })
        .max(0.5, { error: () => tr("El interés no puede pasar del 50 %.", "The interest rate can't be more than 50%.") })
        .nullable()
        .default(null),
      endDate: isoDate.nullable().default(null),
    }),
  ])
  .refine((v) => v.type !== "loan" || v.endDate === null || v.endDate >= v.asOf, {
    error: () => tr("La fecha de fin no puede ser anterior al saldo.", "The end date can't be before the balance date."),
    path: ["endDate"],
  })
  .nullable();

const rentalSchema = z
  .object({
    monthlyRentCents: positiveAmount,
    communityMonthlyCents: amount.default(0),
    ibiYearlyCents: amount.default(0),
    insuranceYearlyCents: amount.default(0),
    repairsYearlyCents: amount.default(0),
  })
  .nullable();

/** Inmuebles de la persona, por orden de alta. */
export async function listProperties(userId: string): Promise<Property[]> {
  const rows = await tables.properties.all(userId);
  return rows.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Cada inmueble con lo que vale hoy y lo que se debe. Consulta el índice de precios solo si alguno lo usa. */
export async function buildPropertyViews(properties: readonly Property[], recurring: readonly RecurringExpense[], today = todayISO()): Promise<PropertyView[]> {
  const regions = properties.flatMap((p) => (p.autoValue ? (indexRegion(p) ?? []) : []));
  const indexes = await getHousePriceIndexes(regions);
  return properties.map((property) => {
    const region = indexRegion(property);
    return buildPropertyView(property, { recurring, index: (region && indexes.get(region)) ?? null, today });
  });
}

export interface PropertiesOverview {
  views: PropertyView[];
  /** Parte de la persona, en la moneda base. */
  totals: { valueCents: number; debtCents: number; equityCents: number };
  approximate: boolean;
}

export async function getPropertiesOverview(userId: string, baseCurrency: string): Promise<PropertiesOverview> {
  const [properties, recurring] = await Promise.all([listProperties(userId), tables.recurring.all(userId)]);
  const views = await buildPropertyViews(properties, recurring);
  const fx = createFxConverter(baseCurrency);
  const totals = { valueCents: 0, debtCents: 0, equityCents: 0 };
  for (const { property, ownValueCents, debt } of views) {
    totals.valueCents += await fx.convert(ownValueCents, property.currency);
    totals.debtCents += await fx.convert(debt?.ownCents ?? 0, property.currency);
  }
  totals.equityCents = totals.valueCents - totals.debtCents;
  return { views, totals, approximate: fx.approximate };
}

export interface LinkableDebt {
  id: string;
  kind: RecurringKind;
  name: string;
  currency: string;
  pendingCents: number | null;
  monthlyCents: number;
}

/** Lo que necesita la pantalla de un inmueble. null si no es de la persona. */
export async function getPropertyDetail(userId: string, id: string): Promise<{ view: PropertyView; linkable: LinkableDebt[] } | null> {
  const [properties, recurring] = await Promise.all([listProperties(userId), tables.recurring.all(userId)]);
  const property = properties.find((p) => p.id === id);
  if (!property) return null;
  const today = todayISO();
  const [view] = await buildPropertyViews([property], recurring, today);
  const linkedId = property.debt?.type === "recurring" ? property.debt.recurringId : null;
  const taken = linkedElsewhere(properties, id);
  const linkable = recurring
    .filter((r) => r.id === linkedId || (isLinkable(r, today) && r.currency === property.currency && !taken.has(r.id)))
    .sort((a, b) => a.name.localeCompare(b.name, currentLocale()))
    .map(({ id: recurringId, kind, name, currency, pendingCents, monthlyCents }) => ({ id: recurringId, kind, name, currency, pendingCents, monthlyCents }));
  return { view, linkable };
}

/** Gastos recurrentes ya vinculados a otros inmuebles: id → nombre del inmueble. */
function linkedElsewhere(properties: readonly Property[], exceptId: string): Map<string, string> {
  return new Map(properties.flatMap((p) => (p.id !== exceptId && p.debt?.type === "recurring" ? [[p.debt.recurringId, p.name] as const] : [])));
}

export async function saveProperty(userId: string, id: string | null, input: unknown): Promise<Property> {
  const { currentCents, ...data } = parseOrThrow(propertySchema, input);
  return withUserLock(userId, "herramientas", async () => {
    const now = Date.now();
    if (id) {
      const current = await tables.properties.get(userId, id);
      if (!current) throw missingProperty();
      const earlier = current.valuations.find((v) => v.date < data.purchaseDate);
      if (earlier) {
        const date = formatDate(earlier.date, "medium", currentLocale());
        throw fieldError("purchaseDate", tr(`Ya hay un valor anterior, del ${date}. Bórralo antes o cambia la fecha.`, `There's an earlier value, from ${date}. Delete it first or change the date.`));
      }
      const row: Property = { ...current, ...data, currency: current.currency, updatedAt: now };
      await tables.properties.put(userId, row);
      return row;
    }
    if ((await tables.properties.count(userId)) >= MAX_PROPERTIES) throw new ApiError(400, tr(`Puedes tener hasta ${MAX_PROPERTIES} inmuebles.`, `You can have up to ${MAX_PROPERTIES} properties.`));
    const row: Property = {
      id: newId(),
      userId,
      ...data,
      autoValue: true,
      valuations: currentCents ? [{ date: todayISO(), cents: currentCents }] : [],
      debt: null,
      rental: null,
      createdAt: now,
      updatedAt: now,
    };
    await tables.properties.put(userId, row);
    return row;
  });
}

/** Lee el inmueble, le aplica el cambio y lo guarda. `change` valida contra la fila y lanza si no procede. */
async function changeProperty(userId: string, id: string, change: (row: Property) => Partial<Property> | Promise<Partial<Property>>): Promise<Property> {
  return withUserLock(userId, "herramientas", async () => {
    const current = await tables.properties.get(userId, id);
    if (!current) throw missingProperty();
    const row: Property = { ...current, ...(await change(current)), updatedAt: Date.now() };
    await tables.properties.put(userId, row);
    return row;
  });
}

export async function setAutoValue(userId: string, id: string, input: unknown): Promise<Property> {
  const autoValue = parseOrThrow(z.boolean(), input);
  return changeProperty(userId, id, () => ({ autoValue }));
}

/** Apunta lo que vale el inmueble un día. Si ya había un valor de ese día, lo sustituye. */
export async function saveValuation(userId: string, id: string, input: unknown): Promise<Property> {
  const valuation: PropertyValuation = parseOrThrow(valuationSchema, input);
  return changeProperty(userId, id, (row) => {
    if (valuation.date < row.purchaseDate) throw fieldError("date", tr("Ese día aún no lo habías comprado.", "You hadn't bought it yet on that date."));
    const others = row.valuations.filter((v) => v.date !== valuation.date);
    if (others.length >= MAX_VALUATIONS) throw new ApiError(400, tr("Has llegado al máximo de valoraciones. Borra alguna antigua.", "You've reached the maximum number of valuations. Delete an old one."));
    return { valuations: [...others, valuation].sort((a, b) => a.date.localeCompare(b.date)) };
  });
}

export async function deleteValuation(userId: string, id: string, date: unknown): Promise<Property> {
  const day = parseOrThrow(isoDate, date);
  return changeProperty(userId, id, (row) => ({ valuations: row.valuations.filter((v) => v.date !== day) }));
}

/** Vincula una hipoteca de Recurrentes, apunta la deuda aquí o la quita (null). */
export async function saveDebt(userId: string, id: string, input: unknown): Promise<Property> {
  const debt = parseOrThrow(debtSchema, input);
  return changeProperty(userId, id, async (row) => {
    if (debt?.type === "recurring") {
      const [recurring, properties] = await Promise.all([tables.recurring.get(userId, debt.recurringId), tables.properties.all(userId)]);
      if (!recurring || (recurring.kind !== "mortgage" && recurring.kind !== "loan")) {
        throw fieldError("recurringId", tr("Esa hipoteca ya no existe. Elige otra.", "That mortgage no longer exists. Choose another one."));
      }
      if (recurring.currency !== row.currency) {
        throw fieldError("recurringId", tr(`Está en ${recurring.currency} y el inmueble en ${row.currency}.`, `It's in ${recurring.currency} and the property is in ${row.currency}.`));
      }
      const owner = linkedElsewhere(properties, id).get(recurring.id);
      if (owner) throw fieldError("recurringId", tr(`Ya está vinculada a «${owner}».`, `It's already linked to “${owner}”.`));
    }
    return { debt };
  });
}

export async function saveRental(userId: string, id: string, input: unknown): Promise<Property> {
  const rental: PropertyRental | null = parseOrThrow(rentalSchema, input);
  return changeProperty(userId, id, () => ({ rental }));
}

export async function deleteProperty(userId: string, id: string): Promise<void> {
  await withUserLock(userId, "herramientas", async () => {
    if (!(await tables.properties.delete(userId, id))) throw missingProperty();
  });
}

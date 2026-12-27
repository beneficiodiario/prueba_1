"use client";

import { useState, type ReactNode } from "react";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { KeyRound, Landmark, Link2, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { AreaChart } from "@/components/charts";
import { useAction, useAllows } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, CardDescription, CardTitle, ConfirmDialog, Delta, IconButton, PageHeader, ProgressBar, Switch, toast } from "@/components/ui";
import { sampleDates } from "@/features/investments/calc";
import { cn } from "@/lib/cn";
import { dateInTimeZone, formatDate, type ISODate } from "@/lib/dates";
import type { PropertyValuation } from "@/lib/db/schema";
import { formatMoney, formatPercent } from "@/lib/money";
import { routes } from "@/lib/site";
import { deleteValuationAction, saveDebtAction, savePropertyAction, saveRentalAction, saveValuationAction, setAutoValueAction } from "../actions";
import { propertyKind, quarterOf, rentalSummary, valueAt, type DebtView, type PropertyView } from "../calc";
import { findRegion } from "../regions";
import type { LinkableDebt } from "../service";
import { Fact, quarterLabel } from "./bits";
import { DebtSheet } from "./debt-sheet";
import { PropertySheet } from "./property-sheet";
import { RentalSheet } from "./rental-sheet";
import { ValueSheet } from "./value-sheet";

const CHART_POINTS = 48;
/** Primer trimestre del índice del INE. */
const INDEX_START = "2007Q1";
const INE_URL = "https://www.ine.es";

/** Las hojas y la acción con la que guarda cada una. */
const SHEETS = { property: savePropertyAction, value: saveValuationAction, debt: saveDebtAction, rental: saveRentalAction };
type SheetId = keyof typeof SHEETS;

export interface PropertyScreenProps {
  view: PropertyView;
  linkable: LinkableDebt[];
  baseCurrency: string;
  today: ISODate;
}

export function PropertyScreen({ view, linkable, baseCurrency, today }: PropertyScreenProps) {
  const { t, locale, lang } = useI18n();
  const allows = useAllows();
  const [sheet, setSheet] = useState<{ open: SheetId | null; key: number }>({ open: null, key: 0 });
  const show = (open: SheetId) => allows(SHEETS[open]) && setSheet((s) => ({ open, key: s.key + 1 }));
  const close = () => setSheet((s) => ({ ...s, open: null }));
  const { property } = view;
  const share = formatPercent(property.ownershipPercent / 100, { signed: false, digits: property.ownershipPercent % 1 ? 2 : 0, locale });
  const region = findRegion(property.region);

  return (
    <>
      <PageHeader
        back={{ href: routes.properties, label: t("Inmuebles", "Property") }}
        title={property.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {propertyKind(property.kind).label[lang]}
            {region ? ` · ${region.label[lang]}` : ""}
            {property.ownershipPercent < 100 ? <Badge size="sm">{t(`Tuyo al ${share}`, `${share} yours`)}</Badge> : null}
          </span>
        }
        actions={
          <Button size="sm" variant="secondary" leftIcon={<Pencil />} onClick={() => show("property")}>
            {t("Editar", "Edit")}
          </Button>
        }
      />

      <div className="flex flex-col gap-5">
        <Summary view={view} share={share} />
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <ValueCard view={view} today={today} onAdd={() => show("value")} />
          <div className="flex min-w-0 flex-col gap-5">
            <DebtCard view={view} linkable={linkable} share={share} onEdit={() => show("debt")} />
            {property.kind !== "home" || property.rental ? <RentalCard view={view} onEdit={() => show("rental")} /> : null}
          </div>
        </div>
      </div>

      <PropertySheet key={`property-${sheet.key}`} open={sheet.open === "property"} onClose={close} property={property} baseCurrency={baseCurrency} />
      <ValueSheet key={`value-${sheet.key}`} open={sheet.open === "value"} onClose={close} property={property} />
      <DebtSheet key={`debt-${sheet.key}`} open={sheet.open === "debt"} onClose={close} property={property} linkable={linkable} />
      <RentalSheet key={`rental-${sheet.key}`} open={sheet.open === "rental"} onClose={close} property={property} />
    </>
  );
}

function useMoney(currency: string) {
  const { locale } = useI18n();
  return (cents: number, signed = false) => formatMoney(cents, currency, { locale, trimZeros: true, signed });
}

/** Lo que ya es suyo: su parte del valor menos su parte de la deuda. */
function Summary({ view: { property, ownValueCents, equityCents, debt }, share }: { view: PropertyView; share: string }) {
  const { t, locale } = useI18n();
  const money = useMoney(property.currency);
  const owed = debt?.ownCents ?? 0;
  const ratio = ownValueCents > 0 ? equityCents / ownValueCents : 0;
  const shared = property.ownershipPercent < 100;
  return (
    <Card variant="solid" className="flex flex-col gap-3">
      <div>
        <p className="text-sm text-fg-muted">{owed > 0 ? t("Lo que ya es tuyo", "What's already yours") : shared ? t(`Tu parte (${share})`, `Your share (${share})`) : t("Lo que vale hoy", "What it's worth today")}</p>
        <p className={cn("money text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight [overflow-wrap:anywhere]", equityCents < 0 ? "text-danger-fg" : "text-fg")}>{money(equityCents)}</p>
      </div>
      {owed > 0 ? (
        <>
          <ProgressBar value={ratio} ariaLabel={t("Parte ya tuya", "Share already yours")} />
          <p className="text-[15px] text-fg-muted">
            {equityCents < 0
              ? `${t("Debes más de lo que vale.", "You owe more than it's worth.")} `
              : `${t("Ya es tuyo el", "You already own")} ${formatPercent(ratio, { signed: false, digits: 0, locale })}. `}
            {shared ? t(`Tu parte (${share}) vale`, `Your share (${share}) is worth`) : t("Vale", "It's worth")} <span className="money font-semibold text-fg">{money(ownValueCents)}</span>{" "}
            {t("y debes", "and you owe")} <span className="money font-semibold text-fg">{money(owed)}</span>.
          </p>
        </>
      ) : null}
    </Card>
  );
}

function ValueCard({ view, today, onAdd }: { view: PropertyView; today: ISODate; onAdd: () => void }) {
  const allows = useAllows();
  const setAutoValue = useAction(setAutoValueAction);
  const deleteValuation = useAction(deleteValuationAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const { property, value, valueCents } = view;
  const money = useMoney(property.currency);
  const [auto, setAuto] = useState(property.autoValue);
  const [removing, setRemoving] = useState<PropertyValuation | null>(null);
  const [busy, setBusy] = useState(false);
  const change = valueCents - property.purchaseCents;
  const dates = sampleDates(property.purchaseDate, today, CHART_POINTS);

  async function toggle(next: boolean) {
    if (!allows(setAutoValueAction)) return;
    setAuto(next);
    setBusy(true);
    const result = await setAutoValue(property.id, next);
    setBusy(false);
    if (!result.ok) {
      setAuto(!next);
      toast.error(result.error);
      return;
    }
    router.refresh();
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    const result = await deleteValuation(property.id, removing.date);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRemoving(null);
    toast.success(t("Valor eliminado", "Value deleted"));
    router.refresh();
  }

  return (
    <Card as="section" className="flex min-w-0 flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle as="h2">{t("Valor", "Value")}</CardTitle>
          <p className="money mt-1 text-2xl font-bold text-fg [overflow-wrap:anywhere]">{money(valueCents)}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
            {change === 0 ? t("Igual que cuando lo compraste", "Same as when you bought it") : (
              <>
                <Delta ratio={change / property.purchaseCents} size="sm" />
                <span className="money">{money(change, true)}</span> {t("desde la compra", "since you bought it")}
              </>
            )}
          </p>
        </div>
        <Badge tone={value.estimatedTo ? "brand" : "neutral"}>{value.estimatedTo ? t("Estimación", "Estimate") : t("Tu valor", "Your value")}</Badge>
      </div>

      {dates.length > 1 ? (
        <div className="-mx-2">
          <AreaChart
            data={dates.map((date) => ({ label: formatDate(date, "medium", locale), value: valueAt(value.points, date) }))}
            height={130}
            showAxis={false}
            showGrid={false}
            formatValue={(n) => money(Math.round(n))}
            ariaLabel={t("Valor del inmueble desde la compra", "Property value since you bought it")}
          />
          <p aria-hidden className="flex justify-between px-2 text-xs text-fg-subtle">
            <span>{formatDate(property.purchaseDate, "medium", locale)}</span>
            <span>{t("Hoy", "Today")}</span>
          </p>
        </div>
      ) : null}

      <ValueSource view={view} />

      {view.region ? (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <label htmlFor="auto-value" className="text-sm font-medium text-fg">
            {t("Actualizar con el índice de precios", "Update with the house price index")}
            <span className="block font-normal text-fg-subtle">{t("Si lo apagas, cuenta el último valor que hayas puesto tú.", "Turn it off to use the last value you set yourself.")}</span>
          </label>
          <Switch id="auto-value" checked={auto} onCheckedChange={toggle} disabled={busy} />
        </div>
      ) : null}

      <div className="border-t border-line pt-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-fg">{t("Valores que has puesto", "Values you've set")}</h3>
          <Button size="sm" variant="soft" leftIcon={<Plus strokeWidth={2.6} />} onClick={onAdd}>
            {t("Poner un valor", "Set a value")}
          </Button>
        </div>
        <ul className="mt-1 divide-y divide-line">
          {[...property.valuations].reverse().map((v) => (
            <li key={v.date} className="flex min-h-12 items-center justify-between gap-3 text-[15px]">
              <span className="min-w-0 text-fg-muted">{formatDate(v.date, "medium", locale)}</span>
              <span className="flex items-center gap-1">
                <span className="money font-semibold text-fg">{money(v.cents)}</span>
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={`${t("Eliminar el valor del", "Delete the value from")} ${formatDate(v.date, "medium", locale)}`}
                  onClick={() => setRemoving(v)}
                >
                  <Trash2 />
                </IconButton>
              </span>
            </li>
          ))}
          <li className="flex min-h-12 items-center justify-between gap-3 text-[15px]">
            <span className="min-w-0 text-fg-muted">
              {formatDate(property.purchaseDate, "medium", locale)}
              <span className="block text-[13px] text-fg-subtle">
                {t("Compra", "Purchase")}
                {property.purchaseCostsCents > 0 ? ` · ${t("más", "plus")} ${money(property.purchaseCostsCents)} ${t("de gastos", "in costs")}` : ""}
              </span>
            </span>
            <span className="money font-semibold text-fg">{money(property.purchaseCents)}</span>
          </li>
        </ul>
      </div>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        loading={busy}
        title={t("¿Eliminar este valor?", "Delete this value?")}
        description={t("El inmueble volverá a contar con el valor anterior.", "The property will go back to its previous value.")}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </Card>
  );
}

/** De dónde sale el valor: la estimación con su fuente y su fecha, o por qué no se puede estimar. */
function ValueSource({ view: { property, value, region: regionId, indexMissing, indexFetchedAt } }: { view: PropertyView }) {
  const { t, locale, lang } = useI18n();
  const region = findRegion(regionId)?.label[lang] ?? "";
  const anchorDate = formatDate(value.anchor.date, "medium", locale);
  const boughtThen = value.anchor.date === property.purchaseDate;

  if (value.estimatedTo) {
    return (
      <div className="rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
        <p>
          {boughtThen
            ? t(`Es el precio de compra (${anchorDate}) actualizado con lo que ha cambiado la vivienda en ${region} hasta el ${quarterLabel(value.estimatedTo, lang)}.`, `This is the purchase price (${anchorDate}) updated with how home prices have changed in ${region} up to ${quarterLabel(value.estimatedTo, lang)}.`)
            : t(`Es tu valor del ${anchorDate} actualizado con lo que ha cambiado la vivienda en ${region} hasta el ${quarterLabel(value.estimatedTo, lang)}.`, `This is your value from ${anchorDate} updated with how home prices have changed in ${region} up to ${quarterLabel(value.estimatedTo, lang)}.`)}{" "}
          <strong className="font-semibold text-fg">{t("Es una estimación orientativa, no una tasación.", "It's a rough estimate, not an appraisal.")}</strong>
        </p>
        <p className="mt-2 text-[13px] text-fg-subtle">
          {t("Índice de Precios de Vivienda. Elaboración propia con datos extraídos del sitio web del INE:", "House Price Index. Prepared by us with data from the website of INE, Spain's statistics office:")}{" "}
          <a href={INE_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-fg underline underline-offset-2">
            www.ine.es
          </a>
          {indexFetchedAt ? `. ${t("Datos consultados el", "Data retrieved on")} ${formatDate(dateInTimeZone(new Date(indexFetchedAt)), "medium", locale)}.` : "."}
        </p>
      </div>
    );
  }

  const reason = !propertyKind(property.kind).dwelling
    ? t("El índice de precios del INE solo mide viviendas: aquí cuenta el último valor que pongas tú.", "The official price index only covers homes, so the last value you set is used here.")
    : regionId === null
      ? property.currency === "EUR"
        ? t("Si indicas la comunidad autónoma, podemos estimar cuánto vale hoy con el índice de precios del INE.", "If you set the region of Spain, we can estimate today's value with the official price index.")
        : t("Solo podemos estimar viviendas en España y en euros: aquí cuenta el último valor que pongas tú.", "We can only estimate homes in Spain, in euros, so the last value you set is used here.")
      : !property.autoValue
        ? t(`Cuenta el valor que pusiste el ${anchorDate}.`, `This is the value you set on ${anchorDate}.`)
        : indexMissing
          ? t("Ahora mismo no podemos consultar el índice del INE: enseñamos el último valor que conocemos.", "We can't reach the official price index right now, so we're showing the last value we know.")
          : quarterOf(value.anchor.date) < INDEX_START
            ? t("El índice del INE empieza en 2007. Pon un valor de después y lo mantendremos al día.", "The official index starts in 2007. Set a later value and we'll keep it up to date.")
            : t(`Es el valor del ${anchorDate}. Lo actualizaremos cuando el INE publique el siguiente trimestre.`, `This is the value from ${anchorDate}. We'll update it when the next quarter of the official index is published.`);
  return <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">{reason}</p>;
}

function SectionHeader({ title, onEdit }: { title: string; onEdit?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between gap-3">
      <CardTitle as="h2">{title}</CardTitle>
      {onEdit ? (
        <Button size="sm" variant="ghost" leftIcon={<Pencil />} aria-label={`${t("Editar", "Edit")}: ${title}`} onClick={onEdit}>
          {t("Editar", "Edit")}
        </Button>
      ) : null}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-field bg-warning/14 px-4 py-3 text-sm text-warning-fg">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

function DebtCard({ view: { property, debt, debtMissing }, linkable, share, onEdit }: { view: PropertyView; linkable: LinkableDebt[]; share: string; onEdit: () => void }) {
  const { t } = useI18n();
  const title = t("Hipoteca", "Mortgage");
  // Una hipoteca de Recurrentes sin vincular también resta: junto a otra apuntada aquí, puede ser la misma dos veces.
  const loose = linkable.find((r) => r.kind === "mortgage" && (r.pendingCents ?? 0) > 0);

  if (!debt) {
    return (
      <Card as="section" className="flex min-w-0 flex-col gap-3">
        <SectionHeader title={title} />
        {debtMissing ? <Notice>{t("El gasto recurrente que tenías vinculado ya no existe, así que esta deuda ha dejado de restar.", "The recurring expense you linked no longer exists, so this debt is no longer counted.")}</Notice> : null}
        <CardDescription>
          {loose
            ? t(`Tienes «${loose.name}» en Recurrentes. Vincúlala y verás cuánto de este inmueble ya es tuyo.`, `You have “${loose.name}” in Recurring. Link it to see how much of this property is already yours.`)
            : t("Si te queda hipoteca, apúntala y verás cuánto de este inmueble ya es tuyo.", "If there's still a mortgage on it, add it to see how much of this property is already yours.")}
        </CardDescription>
        <Button size="sm" variant="soft" leftIcon={loose ? <Link2 /> : <Landmark />} onClick={onEdit} className="self-start">
          {loose ? t("Vincular la hipoteca", "Link the mortgage") : t("Añadir hipoteca", "Add mortgage")}
        </Button>
      </Card>
    );
  }

  return (
    <Card as="section" className="flex min-w-0 flex-col gap-2">
      <SectionHeader title={title} onEdit={onEdit} />
      {debt.source === "loan" && loose ? (
        <Notice>
          {t(`También tienes «${loose.name}» en Recurrentes y resta aparte. Si es la misma hipoteca, vincúlala para no contarla dos veces.`, `You also have “${loose.name}” in Recurring, which counts separately. If it's the same mortgage, link it so it isn't counted twice.`)}
        </Notice>
      ) : null}
      {debt.unknown ? (
        <Notice>
          {t(`«${debt.name}» no tiene saldo pendiente, así que no podemos restar nada.`, `“${debt.name}” has no outstanding balance, so there's nothing we can subtract.`)}{" "}
          <Link href={routes.recurring} className="font-semibold underline underline-offset-2">
            {t("Ponlo en Recurrentes", "Add it in Recurring")}
          </Link>
        </Notice>
      ) : null}
      {debt.neverEnds ? <Notice>{t("Con esta cuota no se llega a pagar ni los intereses. Revisa la cuota o el interés.", "This payment doesn't even cover the interest. Check the payment or the rate.")}</Notice> : null}
      <DebtFacts debt={debt} currency={property.currency} share={property.debt?.shared ? share : null} />
      {debt.source === "recurring" ? (
        <p className="text-[13px] text-fg-subtle">
          {t(`Vinculada a «${debt.name}». Baja con cada cargo que marques en `, `Linked to “${debt.name}”. It goes down with every payment you record in `)}
          <Link href={routes.recurring} className="font-medium text-brand-fg underline underline-offset-2">
            {t("Recurrentes", "Recurring")}
          </Link>
          .
        </p>
      ) : (
        <p className="text-[13px] text-fg-subtle">
          {debt.monthlyCents
            ? t("Calculado desde el saldo que apuntaste, como si pagaras la cuota cada mes. Si amortizas, corrígelo.", "Worked out from the balance you entered, assuming you pay every month. If you pay extra, update it.")
            : t("Sin la cuota no podemos bajar la deuda sola: actualiza lo que queda de vez en cuando.", "Without the monthly payment we can't bring the debt down for you, so update the balance now and then.")}
        </p>
      )}
    </Card>
  );
}

function DebtFacts({ debt, currency, share }: { debt: DebtView; currency: string; /** null = la deuda es solo suya. */ share: string | null }) {
  const { t, locale } = useI18n();
  const money = useMoney(currency);
  return (
    <dl className="divide-y divide-line">
      {debt.unknown ? null : (
        <Fact label={t("Queda por pagar", "Left to pay")} strong>
          {money(debt.pendingCents)}
        </Fact>
      )}
      {share ? <Fact label={t(`Tu parte (${share})`, `Your share (${share})`)}>{money(debt.ownCents)}</Fact> : null}
      {debt.monthlyCents ? <Fact label={t("Cuota al mes", "Monthly payment")}>{money(debt.monthlyCents)}</Fact> : null}
      {debt.nextPayment ? (
        <>
          <Fact label={t("Intereses de la próxima cuota", "Interest in the next payment")}>{money(debt.nextPayment.interestCents)}</Fact>
          <Fact label={t("Capital de la próxima cuota", "Principal in the next payment")}>{money(debt.nextPayment.principalCents)}</Fact>
        </>
      ) : null}
      {debt.endDate && !debt.neverEnds ? (
        <Fact label={t("Termina", "Ends")} hint={debt.endEstimated ? t("Calculado con la cuota y el interés de ahora", "Based on the current payment and rate") : undefined}>
          <span className="whitespace-nowrap">{formatDate(debt.endDate, debt.endEstimated ? "month-year" : "medium", locale)}</span>
        </Fact>
      ) : null}
    </dl>
  );
}

function RentalCard({ view: { property }, onEdit }: { view: PropertyView; onEdit: () => void }) {
  const { t, locale } = useI18n();
  const money = useMoney(property.currency);
  const { rental, purchaseCents, purchaseCostsCents } = property;
  const title = t("Alquiler", "Rental");

  if (!rental) {
    return (
      <Card as="section" className="flex min-w-0 flex-col gap-3">
        <SectionHeader title={title} />
        <CardDescription>{t("Si lo alquilas, apunta lo que cobras y lo que te cuesta y te diremos qué rentabilidad da.", "If you rent it out, add what you charge and what it costs you, and we'll work out the yield.")}</CardDescription>
        <Button size="sm" variant="soft" leftIcon={<KeyRound />} onClick={onEdit} className="self-start">
          {t("Añadir alquiler", "Add rental")}
        </Button>
      </Card>
    );
  }

  const r = rentalSummary(rental, property);
  const percent = (ratio: number) => formatPercent(ratio, { signed: false, digits: 2, locale });
  return (
    <Card as="section" className="flex min-w-0 flex-col gap-3">
      <SectionHeader title={title} onEdit={onEdit} />
      <dl className="divide-y divide-line">
        <Fact label={t("Alquiler de un año", "Rent for a year")}>{money(r.yearlyIncomeCents)}</Fact>
        {[
          { label: t("Comunidad", "Community fees"), cents: rental.communityMonthlyCents * 12 },
          { label: "IBI", cents: rental.ibiYearlyCents },
          { label: t("Seguro", "Insurance"), cents: rental.insuranceYearlyCents },
          { label: t("Derramas y arreglos", "Repairs and one-offs"), cents: rental.repairsYearlyCents },
        ]
          .filter((row) => row.cents > 0)
          .map((row) => (
            <Fact key={row.label} label={row.label}>
              {money(-row.cents)}
            </Fact>
          ))}
        <Fact label={t("Te queda al año", "Left over per year")} strong>
          {money(r.yearlyNetCents)}
        </Fact>
      </dl>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Yield
          label={t("Rentabilidad bruta", "Gross yield")}
          value={percent(r.grossRatio)}
          formula={t("alquiler de un año ÷ precio de compra", "a year's rent ÷ purchase price")}
          figures={`${money(r.yearlyIncomeCents)} ÷ ${money(purchaseCents)}`}
        />
        <Yield
          label={t("Rentabilidad neta", "Net yield")}
          value={percent(r.netRatio)}
          formula={t("(alquiler − gastos) ÷ (precio + gastos de compra)", "(rent − costs) ÷ (price + purchase costs)")}
          figures={`(${money(r.yearlyIncomeCents)} − ${money(r.yearlyExpensesCents)}) ÷ (${money(purchaseCents)} + ${money(purchaseCostsCents)})`}
        />
      </div>
      <p className="text-[13px] text-fg-subtle">
        {t("Del inmueble entero, antes de impuestos y sin contar la hipoteca.", "For the whole property, before tax and without the mortgage.")}
      </p>
    </Card>
  );
}

function Yield({ label, value, formula, figures }: { label: string; value: string; formula: string; figures: string }) {
  return (
    <div className="min-w-0 rounded-field bg-surface-sunken px-4 py-3">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className="money text-xl font-bold text-fg">{value}</p>
      <p className="mt-1 text-[13px] text-fg-muted">{formula}</p>
      <p className="money text-[13px] text-fg-subtle [overflow-wrap:anywhere]">{figures}</p>
    </div>
  );
}

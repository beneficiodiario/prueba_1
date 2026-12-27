"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Download, FileText, Lock } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, CardDescription, CardTitle, EmptyState, Field, Money, Select, toast } from "@/components/ui";
import { kindLabel } from "@/features/investments/types";
import { startPlanPurchaseAction } from "@/features/plans/actions";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { downloadFile } from "@/lib/download";
import { formatMoney, formatUnits } from "@/lib/money";
import type { TaxGroupId, TaxReport, TaxSale } from "../server";
import { toolUrl } from "../tools";
import { Notes, Notice, Stat } from "./bits";

/** Informe de un ejercicio, o solo el año si aún no se ha comprado. */
export type TaxPanelReport = { kind: "open"; report: TaxReport } | { kind: "locked"; year: number; years: number[]; priceCents: number; forSale: boolean };

export function TaxPanel({ view, today }: { view: TaxPanelReport; today: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { year, years } = view.kind === "open" ? view.report : view;
  const options = [...new Set([year, Number(today.slice(0, 4)), ...years])].sort((a, b) => b - a);

  return (
    <section aria-labelledby="tax-title" className="flex flex-col gap-4">
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <CardTitle id="tax-title">{t("Ganancias y pérdidas por ventas", "Gains and losses on sales")}</CardTitle>
            <CardDescription>{t("Lo que has vendido cada año, calculado por FIFO y en euros.", "What you sold each year, worked out with FIFO and in euros.")}</CardDescription>
          </div>
          <Field label={t("Ejercicio", "Tax year")} className="w-32">
            <Select value={String(year)} disabled={pending} onChange={(e) => startTransition(() => router.replace(`${toolUrl("impuestos")}&ejercicio=${e.target.value}`, { scroll: false }))}>
              {options.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className={cn("transition-opacity duration-150", pending && "opacity-50")} aria-busy={pending}>
          {view.kind === "open" ? <Report report={view.report} /> : <Locked {...view} />}
          {view.kind === "open" && view.report.excluded.length > 0 && <Excluded report={view.report} />}
        </div>
      </Card>
      <Notes>
        <p>
          {t(
            "Se vende primero lo que compraste primero, que es como lo pide Hacienda. El coste incluye las comisiones de compra y a la venta se le restan las suyas; lo que está en otra moneda se pasa a euros con el cambio de cada día.",
            "What you bought first is sold first, as the Spanish tax office asks. The cost includes purchase fees and sale fees are deducted; other currencies are converted to euros at each day’s rate.",
          )}
        </p>
        <p>
          {t(
            "Sale de lo que has apuntado en Velora, así que revísalo antes de declarar. No distingue los traspasos entre fondos (que no tributan) y, si has dado de alta el mismo valor dos veces, calcula cada uno aparte. No incluye dividendos, intereses ni staking.",
            "It comes from what you’ve recorded in Velora, so check it before filing. It can’t tell transfers between funds apart (which aren’t taxed in Spain) and, if you added the same security twice, each one is worked out separately. Dividends, interest and staking aren’t included.",
          )}
        </p>
        <p>
          {t(
            "Tampoco están los planes de pensiones, el crowdfunding, los depósitos, letras y bonos, las opciones ni los metales físicos: tributan con reglas propias que aquí no aplicamos.",
            "Pension plans, crowdfunding, deposits, bills and bonds, options and physical metals aren’t included either: they’re taxed under their own rules, which we don’t apply here.",
          )}
        </p>
        <p>
          {t(
            "Las recompras se miran a dos meses, el plazo de lo que cotiza en mercados regulados de la UE. Si algo tuyo no cotiza ahí, el plazo puede ser de un año.",
            "Buy-backs are checked over two months, the period for securities traded on EU regulated markets. If one of yours isn’t traded there, the period may be a year.",
          )}
        </p>
        <p>{t("Es una ayuda para rellenar la declaración, no asesoramiento fiscal.", "It’s meant to help you fill in your return; it isn’t tax advice.")}</p>
      </Notes>
    </section>
  );
}

/** Lo que cerró ese año y no está en las cifras. */
function Excluded({ report: { year, excluded } }: { report: TaxReport }) {
  const { t, lang, locale } = useI18n();
  const kinds = new Intl.ListFormat(locale, { type: "conjunction" }).format(excluded.map((kind) => kindLabel(kind, lang).toLocaleLowerCase(locale)));
  return (
    <div className="mt-5">
      <Notice>
        {t(
          `En ${year} cerraste algo en: ${kinds}. No está en estas cifras porque tributa con sus propias reglas: consúltalo con los datos fiscales de tu entidad.`,
          `In ${year} you closed something in: ${kinds}. It isn’t in these figures because it’s taxed under its own rules: check it against your provider’s tax statement.`,
        )}
      </Notice>
    </div>
  );
}

function Locked({ year, priceCents, forSale }: Extract<TaxPanelReport, { kind: "locked" }>) {
  const { t, locale } = useI18n();
  const [pending, startTransition] = useTransition();
  const price = formatMoney(priceCents, "EUR", { locale });
  const buy = () =>
    startTransition(async () => {
      const result = await startPlanPurchaseAction({ kind: "taxReport", year });
      if (result.ok) window.location.assign(result.data.url);
      else toast.error(result.error);
    });
  return (
    <EmptyState
      icon={<Lock />}
      title={t(`Informe de ${year}`, `${year} report`)}
      description={
        forSale
          ? t(`Todas tus ventas de ${year} con su coste, su ganancia y un archivo para tu gestor. ${price}, un solo pago por ese ejercicio.`, `All your ${year} sales with cost, gain and a file for your adviser. ${price}, one payment for that tax year.`)
          : t("Este ejercicio no está incluido en lo que has comprado.", "This tax year isn’t part of what you’ve bought.")
      }
      action={
        forSale ? (
          <Button onClick={buy} loading={pending}>
            {t(`Comprar por ${price}`, `Buy for ${price}`)}
          </Button>
        ) : undefined
      }
    />
  );
}

function Report({ report }: { report: TaxReport }) {
  const { t, locale } = useI18n();
  const [downloading, startDownload] = useTransition();
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  const download = () =>
    startDownload(async () => {
      const error = await downloadFile(`/api/investor/renta?ejercicio=${report.year}`, `renta-${report.year}.csv`, t);
      if (error) toast.error(error);
    });
  if (report.groups.length === 0) {
    // Cerró algo que no se calcula aquí: decirle que no vendió nada sería falso.
    const onlyExcluded = report.excluded.length > 0;
    return (
      <EmptyState
        icon={<FileText />}
        title={onlyExcluded ? t(`Sin ventas que calcular en ${report.year}`, `No sales to work out in ${report.year}`) : t(`No vendiste nada en ${report.year}`, `You sold nothing in ${report.year}`)}
        description={
          onlyExcluded
            ? t("Aquí solo salen acciones, ETF, fondos, criptomonedas, materias primas y otros activos.", "Only stocks, ETFs, funds, crypto, commodities and other assets show up here.")
            : t("Mientras no vendas, no hay ganancia ni pérdida que declarar por tus inversiones.", "Until you sell, there’s no gain or loss to declare on your investments.")
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            {t(`Resultado de ${report.year}`, `${report.year} result`)}
            {report.provisional && (
              <Badge tone="info" size="sm">
                {t("Año sin cerrar", "Year still open")}
              </Badge>
            )}
          </p>
          <Money cents={report.totals.netCents} currency="EUR" signed colored className="mt-1 block text-[40px] font-extrabold leading-none tracking-[-0.04em]" />
        </div>
        <Button variant="secondary" leftIcon={<Download />} loading={downloading} onClick={download}>
          {t("Descargar CSV", "Download CSV")}
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        <Stat label={t("Ganancias", "Gains")}>{money(report.totals.gainsCents)}</Stat>
        <Stat label={t("Pérdidas", "Losses")}>{money(report.totals.lossesCents)}</Stat>
        <Stat label={t("Valor de venta", "Sale value")}>{money(report.totals.proceedsCents)}</Stat>
        <Stat label={t("Valor de compra", "Purchase value")}>{money(report.totals.costCents)}</Stat>
      </dl>
      {report.toReview > 0 && (
        <Notice>
          {report.toReview === 1
            ? t("Hay 1 venta que tienes que mirar a mano antes de declarar. Está marcada abajo.", "1 sale needs a manual check before filing. It’s marked below.")
            : t(`Hay ${report.toReview} ventas que tienes que mirar a mano antes de declarar. Están marcadas abajo.`, `${report.toReview} sales need a manual check before filing. They’re marked below.`)}
        </Notice>
      )}
      {report.groups.map((group) => (
        <Group key={group.id} group={group} />
      ))}
    </div>
  );
}

function Group({ group }: { group: TaxReport["groups"][number] }) {
  const { t } = useI18n();
  const titles: Record<TaxGroupId, string> = {
    listed: t("Acciones, ETF y fondos", "Stocks, ETFs and funds"),
    crypto: t("Criptomonedas", "Crypto"),
    other: t("Materias primas y otros", "Commodities and other"),
  };
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
        <h3 className="font-display text-base font-bold tracking-tight text-fg">{titles[group.id]}</h3>
        <Money cents={group.totals.netCents} currency="EUR" signed colored className="text-[15px] font-bold" />
      </div>
      <ul className="divide-y divide-line/80">
        {group.sales.map((sale) => (
          <SaleRow key={sale.opId} sale={sale} />
        ))}
      </ul>
    </div>
  );
}

function SaleRow({ sale }: { sale: TaxSale }) {
  const { t, lang, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  const review = sale.rebought || sale.approximate || sale.missingUnits > 0;
  const detailId = `sale-${sale.opId}`;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((v) => !v)}
        className="-mx-2 flex min-h-[64px] w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors duration-150 hover:bg-surface-sunken/70 focus-visible:-outline-offset-2"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-medium text-fg">{sale.name}</span>
            {review && (
              <Badge tone="warning" size="sm">
                {t("Revisar", "Check")}
              </Badge>
            )}
          </span>
          <span className="mt-0.5 block truncate text-sm text-fg-muted">
            {formatDate(sale.date, "medium", locale)} · {formatUnits(sale.units, locale)} {sale.symbol || kindLabel(sale.kind, lang)}
          </span>
        </span>
        <Money cents={sale.gainCents} currency="EUR" signed colored className="shrink-0 text-[15px] font-semibold" />
        <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-fg-subtle transition-transform duration-200 ease-out-quart", open && "rotate-180")} />
      </button>
      <div id={detailId} hidden={!open} className="pb-4 text-sm text-fg-muted">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
          <dt>{t("Valor de venta", "Sale value")}</dt>
          <dd className="money text-right text-fg">{money(sale.proceedsCents)}</dd>
          {sale.lots.map((lot) => (
            <div key={lot.buyId} className="contents">
              <dt>{t(`Compra del ${formatDate(lot.date, "medium", locale)} · ${formatUnits(lot.units, locale)}`, `Bought on ${formatDate(lot.date, "medium", locale)} · ${formatUnits(lot.units, locale)}`)}</dt>
              <dd className="money text-right text-fg">{money(lot.costCents)}</dd>
            </div>
          ))}
        </dl>
        {review && (
          <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-fg">
            {sale.missingUnits > 0 && (
              <li>{t(`No aparece la compra de ${formatUnits(sale.missingUnits, locale)} unidades: cuentan con coste cero hasta que la apuntes.`, `The purchase of ${formatUnits(sale.missingUnits, locale)} units is missing: they count at zero cost until you add it.`)}</li>
            )}
            {sale.approximate && <li>{t("Falta el cambio de divisa de algún día: el importe es aproximado.", "A day’s exchange rate is missing: the amount is approximate.")}</li>}
            {sale.rebought && (
              <li>
                {t(
                  "Compraste lo mismo en los dos meses de antes o de después. Si al acabar el año no lo has vendido, esa pérdida no se puede restar en este ejercicio: queda para cuando vendas lo recomprado.",
                  "You bought the same security in the two months before or after. If you haven’t sold it by the end of the year, that loss can’t be deducted for this tax year: it waits until you sell what you bought back.",
                )}
              </li>
            )}
          </ul>
        )}
        {sale.openUntil && (
          <p className="mt-3">
            {t(`Si vuelves a comprar lo mismo antes del ${formatDate(sale.openUntil, "medium", locale)}, puede que no puedas restar esta pérdida este año.`, `If you buy the same security again before ${formatDate(sale.openUntil, "medium", locale)}, you may not be able to deduct this loss this year.`)}
          </p>
        )}
      </div>
    </li>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Field, Input } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import { routes } from "@/lib/site";
import { rowLabel, unitsLabel } from "../labels";
import type { ConnectionView, Decision, ReviewView } from "../types";

type Of<T extends ReviewView["type"]> = Extract<ReviewView, { type: T }>;

/** Cuántas se ven de una vez: quien ya lo tenía todo apuntado a mano puede tener cientos. */
const PAGE = 10;

/** Un grupo de dudas del mismo tipo, con su explicación y, si hace falta, una respuesta para todas. */
export function ReviewGroup<T extends ReviewView>({ title, description, action, items, children }: { title: string; description: string; action?: ReactNode; items: readonly T[]; children: (item: T) => ReactNode }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(PAGE);
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div>
          <h3 className="text-[15px] font-semibold text-fg">{title}</h3>
          <p className="mt-0.5 max-w-prose text-sm text-fg-muted">{description}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <ul className="divide-y divide-line rounded-2xl border border-line px-4">
        {items.slice(0, shown).map((item) => (
          <li key={item.id} className="py-3">
            {children(item)}
          </li>
        ))}
      </ul>
      {items.length > shown && (
        <Button variant="ghost" size="sm" onClick={() => setShown(shown + 5 * PAGE)} className="self-start">
          {t(`Ver más (${items.length - shown})`, `Show more (${items.length - shown})`)}
        </Button>
      )}
    </section>
  );
}

export function AssetTitle({ name, symbol }: { name: string; symbol: string }) {
  return (
    <p className="text-[15px] font-medium leading-snug text-fg [overflow-wrap:anywhere]">
      {name}
      {symbol && <span className="ml-2 font-mono text-xs font-normal text-fg-subtle">{symbol}</span>}
    </p>
  );
}

/** Lo que llega frente a lo que ya había. */
export function DuplicateRows({ review, source }: { review: Of<"duplicate">; source: string }) {
  const { t, locale } = useI18n();
  const kind = { buy: t("Compra", "Buy"), sell: t("Venta", "Sale"), income: t("Cobro", "Payment") }[review.kind];
  return (
    <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm text-fg-muted">
      <dt>{source}</dt>
      <dd className="text-fg">
        {kind} · {rowLabel(review.fresh, t, locale)}
      </dd>
      <dt>Velora</dt>
      <dd>{rowLabel(review.stored, t, locale)}</dd>
    </dl>
  );
}

/** Lo que una conexión no ha apuntado por su cuenta y espera a que la persona decida. */
export function ConnectionReviews({ connection, name, disabled, onDecide }: { connection: ConnectionView; name: string; disabled: boolean; onDecide: (decisions: Decision[]) => void }) {
  const { t, locale } = useI18n();
  const of = <T extends ReviewView["type"]>(type: T) => connection.reviews.filter((r): r is Of<T> => r.type === type);
  const duplicates = of("duplicate");
  const uncovered = of("uncovered");
  const keepAll = (items: readonly ReviewView[]) => () => onDecide(items.map(({ id }) => ({ id, action: "keep" })));
  const keep = (id: string, label: string) => (
    <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onDecide([{ id, action: "keep" }])}>
      {label}
    </Button>
  );

  return (
    <div className="flex flex-col gap-7">
      <ReviewGroup
        title={t("Puede que ya las tuvieras", "You may already have these")}
        description={t("Se parecen a algo que ya está en Velora. No las hemos apuntado para no contarlas dos veces.", "They look like something that’s already in Velora. We haven’t added them, so nothing is counted twice.")}
        action={
          duplicates.length > 1 && (
            <Button variant="secondary" size="sm" disabled={disabled} onClick={keepAll(duplicates)}>
              {t("Son todas las mismas", "They’re all the same")}
            </Button>
          )
        }
        items={duplicates}
      >
        {(review) => (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <AssetTitle {...review} />
              <DuplicateRows review={review} source={name} />
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {keep(review.id, t("Es la misma", "It’s the same"))}
              <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onDecide([{ id: review.id, action: "add" }])}>
                {t("Es otra: apuntarla", "It’s another: add it")}
              </Button>
            </div>
          </div>
        )}
      </ReviewGroup>

      <ReviewGroup
        title={t("Faltan unidades", "Units missing")}
        description={t(
          `${name} dice que tienes más de lo que sale de tus operaciones. Suele ser algo que compraste antes de lo que se puede leer o que trajiste de otro sitio.`,
          `${name} says you hold more than your transactions add up to. It’s usually something you bought before the history starts, or moved in from elsewhere.`,
        )}
        items={of("missing")}
      >
        {(review) => <MissingForm review={review} disabled={disabled} onDecide={onDecide} />}
      </ReviewGroup>

      <ReviewGroup
        title={t("Ventas sin su compra", "Sales with no purchase")}
        description={t(
          "No sabemos cuándo compraste lo que vendiste, así que no están apuntadas. Añade la compra en Inversiones y las apuntaremos en la próxima lectura.",
          "We don’t know when you bought what you sold, so they haven’t been added. Add the purchase under Investments and we’ll add them on the next update.",
        )}
        action={
          uncovered.length > 1 && (
            <Button variant="secondary" size="sm" disabled={disabled} onClick={keepAll(uncovered)}>
              {t("No apuntar ninguna", "Leave them all out")}
            </Button>
          )
        }
        items={uncovered}
      >
        {(review) => (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <AssetTitle {...review} />
              <p className="mt-0.5 text-sm text-fg-muted">{rowLabel(review.fresh, t, locale)}</p>
            </div>
            {keep(review.id, t("No apuntarla", "Leave it out"))}
          </div>
        )}
      </ReviewGroup>

      <ReviewGroup
        title={t("Sobran unidades", "Too many units")}
        description={t(
          `En Velora tienes apuntadas más que en ${name}. Está bien si las tienes en otro sitio; si no, revisa las operaciones que apuntaste a mano.`,
          `You have more in Velora than in ${name}. That’s fine if you hold them elsewhere; if not, check the transactions you added by hand.`,
        )}
        items={of("surplus")}
      >
        {(review) => (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <AssetTitle {...review} />
              <p className="mt-0.5 text-sm text-fg-muted">
                {t(`${unitsLabel(review.units, t, locale)} de más`, `${unitsLabel(review.units, t, locale)} extra`)}
                {review.stored && (
                  <>
                    {" · "}
                    <Link href={`${routes.investments}/${review.assetId}`} className="font-medium text-brand-fg underline underline-offset-4">
                      {t("Ver operaciones", "View transactions")}
                    </Link>
                  </>
                )}
              </p>
            </div>
            {keep(review.id, t("Está bien así", "That’s fine"))}
          </div>
        )}
      </ReviewGroup>
    </div>
  );
}

function MissingForm({ review, disabled, onDecide }: { review: Of<"missing">; disabled: boolean; onDecide: (decisions: Decision[]) => void }) {
  const { t, locale } = useI18n();
  const [date, setDate] = useState(review.date);
  const [amountCents, setAmountCents] = useState(review.cost?.amountCents ?? null);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (date && amountCents) onDecide([{ id: review.id, action: "open", date, amountCents }]);
      }}
    >
      <div>
        <AssetTitle {...review} />
        <p className="mt-0.5 text-sm text-fg-muted">{t(`Faltan ${unitsLabel(review.units, t, locale)}`, `${unitsLabel(review.units, t, locale)} missing`)}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("Cuándo las compraste", "When you bought them")}>
          <Input type="date" value={date} max={todayISO()} required onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Lo que te costaron en total", "What they cost you in total")}>
          <AmountInput valueCents={amountCents} onChangeCents={setAmountCents} currency={review.currency} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" size="sm" disabled={disabled || !date || !amountCents}>
          {t("Apuntar la compra", "Add the purchase")}
        </Button>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onDecide([{ id: review.id, action: "keep" }])}>
          {t("Dejarlo así", "Leave it as is")}
        </Button>
      </div>
    </form>
  );
}

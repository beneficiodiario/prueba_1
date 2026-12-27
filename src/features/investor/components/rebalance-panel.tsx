"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle, Field, Input, Select, toast } from "@/components/ui";
import { kindLabel } from "@/features/investments/types";
import type { AssetKind } from "@/lib/db/schema";
import { formatMoney, formatPercent } from "@/lib/money";
import { clearTargetsAction, saveTargetsAction } from "../actions";
import { REBALANCE_KINDS, targetsTotal, type RebalanceRow, type Targets } from "../rebalance";
import type { RebalanceView } from "../server";
import { Notes, Notice } from "./bits";

const BANDS = [3, 5, 10, 15] as const;

export function RebalancePanel({ view }: { view: RebalanceView }) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(view.result === null);
  const total = Object.values(view.values).reduce((n, v) => n + (v ?? 0), 0);
  const money = (cents: number) => formatMoney(cents, view.baseCurrency, { locale });

  return (
    <div className="flex flex-col gap-4">
      {editing || !view.result ? (
        <TargetsForm view={view} total={total} onDone={view.result ? () => setEditing(false) : undefined} onSaved={() => setEditing(false)} />
      ) : (
        <>
          <Notice tone={total === 0 ? "neutral" : view.result.drifted ? "warning" : "success"}>
            {total === 0
              ? t("Tu cartera está vacía: cuando apuntes algo, verás aquí cómo se reparte.", "Your portfolio is empty: once you add something, you’ll see how it’s split here.")
              : view.result.drifted
                ? t(`Algún tipo se ha alejado más de ${view.settings.bandPoints} puntos de lo que marcaste.`, `A type has moved more than ${view.settings.bandPoints} points away from what you set.`)
                : t(`Todo está a menos de ${view.settings.bandPoints} puntos de lo que marcaste.`, `Everything is within ${view.settings.bandPoints} points of what you set.`)}
          </Notice>
          <Card>
            <CardHeader
              actions={
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  {t("Cambiar objetivo", "Change target")}
                </Button>
              }
            >
              <CardTitle>{t("Cómo está y cómo lo quieres", "How it is and how you want it")}</CardTitle>
            </CardHeader>
            <ul className="flex flex-col gap-5">
              {view.result.rows.map((row) => (
                <KindRow key={row.kind} row={row} money={money} />
              ))}
            </ul>
            {view.result.drifted && view.result.topUpCents !== null && view.result.topUpCents > 0 && (
              <p className="mt-5 border-t border-line pt-4 text-sm leading-relaxed text-fg-muted">
                {t(
                  `Sin vender nada, volverías a tu reparto con ${money(view.result.topUpCents)} de dinero nuevo puesto en lo que falta.`,
                  `Without selling anything, you’d be back to your allocation with ${money(view.result.topUpCents)} of new money put into what’s short.`,
                )}
              </p>
            )}
          </Card>
          {view.stale && <Notice>{t("Algún precio no está al día: los pesos pueden variar.", "Some prices are out of date: the weights may change.")}</Notice>}
        </>
      )}
      <Notes>
        <p>
          {t(
            "Compara tu cartera con el reparto que pongas tú. Velora no te dice cuál elegir ni qué comprar o vender. Vender puede tener impuestos y comisiones.",
            "It compares your portfolio with the allocation you set. Velora doesn’t tell you which one to choose or what to buy or sell. Selling may involve taxes and fees.",
          )}
        </p>
        {view.hasOptions && (
          <p>{t("Tus opciones no entran en el reparto: lo que valen no dice cuánto arriesgas con ellas.", "Your options aren’t part of the allocation: their value doesn’t say how much you’re risking with them.")}</p>
        )}
        <p>{t("Lo revisamos cada mañana y te avisamos una vez cuando se sale del margen, si tienes activados los avisos.", "We check it every morning and let you know once when it goes out of range, if you have notifications on.")}</p>
      </Notes>
    </div>
  );
}

function KindRow({ row, money }: { row: RebalanceRow; money: (cents: number) => string }) {
  const { t, lang, locale } = useI18n();
  const percent = (value: number) => formatPercent(value / 100, { signed: false, digits: 1, locale });
  return (
    <li className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex items-center gap-2 text-[15px] font-medium text-fg">
          {kindLabel(row.kind, lang)}
          {row.out && <Badge tone="warning" size="sm">{t("Fuera de margen", "Out of range")}</Badge>}
        </span>
        <span className="text-sm text-fg-muted">
          <span className="money font-semibold text-fg">{percent(row.current)}</span> {t("de", "of")} {percent(row.target)}
        </span>
      </div>
      {/* La barra es lo que pesa hoy; la marca, lo que debería pesar. */}
      <div aria-hidden className="relative h-2.5 rounded-pill bg-surface-sunken">
        <div className="h-full rounded-pill bg-brand-500" style={{ width: `${Math.min(100, row.current)}%` }} />
        <div className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-fg ring-2 ring-surface" style={{ left: `${Math.min(100, row.target)}%` }} />
      </div>
      <p className="text-[13px] text-fg-muted">
        {money(row.valueCents)}
        {row.moveCents !== 0 && (
          <>
            {" · "}
            {row.moveCents > 0 ? t(`faltan ${money(row.moveCents)}`, `${money(row.moveCents)} short`) : t(`sobran ${money(-row.moveCents)}`, `${money(-row.moveCents)} over`)}
          </>
        )}
      </p>
    </li>
  );
}

/** El reparto actual, redondeado para que sume 100: un punto de partida que se entiende. */
function currentTargets(values: RebalanceView["values"], total: number): Targets {
  if (total === 0) return {};
  const parts = (Object.entries(values) as [AssetKind, number][]).map(([kind, v]) => ({ kind, exact: (v / total) * 100 }));
  const rounded = parts.map((p) => ({ ...p, value: Math.floor(p.exact) }));
  let left = 100 - rounded.reduce((n, p) => n + p.value, 0);
  for (const p of [...rounded].sort((a, b) => b.exact - b.value - (a.exact - a.value))) if (left-- > 0) p.value++;
  return Object.fromEntries(rounded.map((p) => [p.kind, p.value]));
}

function TargetsForm({ view, total, onDone, onSaved }: { view: RebalanceView; total: number; onDone?: () => void; onSaved: () => void }) {
  const { t, lang } = useI18n();
  const [targets, setTargets] = useState<Targets>(view.settings.targets ?? currentTargets(view.values, total));
  const [band, setBand] = useState(view.settings.bandPoints);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sum = targetsTotal(targets);

  const save = () =>
    startTransition(async () => {
      const result = await saveTargetsAction({ targets, bandPoints: band });
      if (!result.ok) return setError(result.fieldErrors?.targets ?? result.error);
      toast.success(t("Reparto guardado", "Allocation saved"));
      onSaved();
    });
  const clear = () =>
    startTransition(async () => {
      const result = await clearTargetsAction();
      if (!result.ok) return setError(result.error);
      setTargets(currentTargets(view.values, total));
      toast.success(t("Reparto borrado", "Allocation deleted"));
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("¿Cómo quieres repartir tu cartera?", "How do you want to split your portfolio?")}</CardTitle>
      </CardHeader>
      <CardDescription className="-mt-2 mb-5">
        {view.settings.targets || total === 0
          ? t("Pon un porcentaje a cada tipo. Tienen que sumar 100.", "Set a percentage for each type. They have to add up to 100.")
          : t("Hemos puesto tu reparto de hoy. Cámbialo por el que quieras: tiene que sumar 100.", "We’ve filled in today’s split. Change it to the one you want: it has to add up to 100.")}
      </CardDescription>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          save();
        }}
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {REBALANCE_KINDS.map((kind) => (
            <Field key={kind} label={kindLabel(kind, lang)}>
              <Input
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                placeholder="0"
                value={targets[kind] ? String(targets[kind]) : ""}
                onChange={(e) => {
                  const value = Math.min(100, Number(e.target.value.replace(/\D/g, "") || 0));
                  setTargets((current) => ({ ...current, [kind]: value }));
                  setError(null);
                }}
              />
            </Field>
          ))}
        </div>
        <Field label={t("Avisarme cuando un tipo se desvíe", "Let me know when a type drifts by")}>
          <Select value={String(band)} onChange={(e) => setBand(Number(e.target.value))}>
            {[...new Set([...BANDS, band])].sort((a, b) => a - b).map((b) => (
              <option key={b} value={b}>
                {t(`más de ${b} puntos`, `more than ${b} points`)}
              </option>
            ))}
          </Select>
        </Field>
        <p role="status" className="text-sm text-fg-muted">
          {t("Suma", "Total")}: <span className="money font-semibold text-fg">{sum} %</span>
          {sum !== 100 && ` · ${sum < 100 ? t(`faltan ${100 - sum}`, `${100 - sum} to go`) : t(`sobran ${sum - 100}`, `${sum - 100} too many`)}`}
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger-fg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={pending} disabled={sum !== 100}>
            {t("Guardar reparto", "Save allocation")}
          </Button>
          {onDone && (
            <Button variant="secondary" onClick={onDone} disabled={pending}>
              {t("Cancelar", "Cancel")}
            </Button>
          )}
          {view.settings.targets && (
            <Button variant="ghost" onClick={clear} disabled={pending}>
              {t("Borrar objetivo", "Delete target")}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

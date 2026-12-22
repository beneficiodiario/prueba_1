"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Card, CardDescription, CardTitle, Checkbox, Field, ProgressBar, toast } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatUnits } from "@/lib/money";
import { saveModel721Action } from "../actions";
import { INCREASE_CENTS, THRESHOLD_CENTS } from "../model721";
import type { Model721View } from "../server";
import { Notes, Notice } from "./bits";

const AEAT_721 = "https://sede.agenciatributaria.gob.es/Sede/procedimientos/GI55.shtml";

export function Model721Panel({ view }: { view: Model721View }) {
  const { t, locale } = useI18n();
  const [foreign, setForeign] = useState(() => new Set(view.foreignAssetIds));
  const [typed, setDeclared] = useState<number | null>(view.lastDeclaredCents);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const money = (cents: number) => formatMoney(cents, "EUR", { locale, trimZeros: true });
  const declared = typed || null;
  const saved = new Set(view.foreignAssetIds);
  const marked = view.assets.some((a) => a.foreign);
  const dirty = declared !== view.lastDeclaredCents || foreign.size !== saved.size || [...foreign].some((id) => !saved.has(id));
  const day = formatDate(view.valuedOn, "medium", locale);
  const deadline = formatDate(view.deadline, "medium", locale);

  const save = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveModel721Action({ foreignAssetIds: [...foreign], lastDeclaredCents: declared });
      if (result.ok) toast.success(t("Guardado", "Saved"));
      else setError(result.error);
    });

  return (
    <section aria-labelledby="m721-title" className="flex flex-col gap-4">
      <Card className="flex flex-col gap-5">
        <div>
          <CardTitle id="m721-title">{t("Modelo 721: cripto en el extranjero", "Form 721: crypto held abroad")}</CardTitle>
          <CardDescription>
            {t(
              `Se informa a Hacienda si a 31 de diciembre tienes más de ${money(THRESHOLD_CENTS)} en criptomonedas guardadas por plataformas de fuera de España. Las de tu propia wallet no cuentan.`,
              `You report to the Spanish tax office if on 31 December you hold more than ${money(THRESHOLD_CENTS)} in crypto kept by platforms outside Spain. What’s in your own wallet doesn’t count.`,
            )}
          </CardDescription>
        </div>

        {view.assets.length === 0 && view.lastDeclaredCents === null ? (
          <p className="text-sm text-fg-muted">{t(`No tenías criptomonedas en Inversiones a ${day}.`, `You had no crypto in Investments on ${day}.`)}</p>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {view.status === "gone" && <Status view={view} money={money} deadline={deadline} day={day} />}
            {marked && (
              <div className="flex flex-col gap-3">
                <Status view={view} money={money} deadline={deadline} day={day} />
                <div className="flex items-baseline justify-between gap-3 text-sm text-fg-muted">
                  <span>{view.open ? t(`Valor a ${day}`, `Value on ${day}`) : t("Valor hoy", "Value today")}</span>
                  <span className="money text-base font-bold text-fg">{money(view.totalCents)}</span>
                </div>
                {view.lastDeclaredCents === null && (
                  <ProgressBar value={view.totalCents / THRESHOLD_CENTS} tone={view.totalCents > THRESHOLD_CENTS ? "warning" : "brand"} ariaLabel={t(`Sobre el límite de ${money(THRESHOLD_CENTS)}`, `Of the ${money(THRESHOLD_CENTS)} limit`)} />
                )}
                {view.incomplete && view.status !== "unknown" && <Notice>{t("Falta el precio de alguna, así que el total real es mayor.", "One of the prices is missing, so the real total is higher.")}</Notice>}
              </div>
            )}
            {view.assets.length > 0 && (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-2 text-sm font-medium text-fg">{t("¿Cuáles guardas en una plataforma extranjera?", "Which ones do you keep on a foreign platform?")}</legend>
              {view.assets.map((a) => (
                <Checkbox
                  key={a.assetId}
                  checked={foreign.has(a.assetId)}
                  onCheckedChange={(on) =>
                    setForeign((current) => {
                      const next = new Set(current);
                      if (on) next.add(a.assetId);
                      else next.delete(a.assetId);
                      return next;
                    })
                  }
                  label={a.name}
                  description={`${formatUnits(a.units, locale)} ${a.symbol}${a.valueCents !== null ? ` · ${money(a.valueCents)}` : ""}`}
                />
              ))}
            </fieldset>
            )}
            <Field
              label={t("Último valor declarado", "Last value declared")}
              hint={t(
                `Solo si ya presentaste el 721. Se repite cuando el valor sube más de ${money(INCREASE_CENTS)} o dejas de tener lo que declaraste.`,
                `Only if you’ve filed a 721 before. You file again when the value rises by more than ${money(INCREASE_CENTS)} or you no longer hold what you declared.`,
              )}
            >
              <AmountInput valueCents={typed} onChangeCents={setDeclared} currency="EUR" />
            </Field>
            {error && (
              <p role="alert" className="text-sm text-danger-fg">
                {error}
              </p>
            )}
            <div>
              <Button type="submit" loading={pending} disabled={!dirty}>
                {t("Guardar", "Save")}
              </Button>
            </div>
          </form>
        )}
      </Card>
      <Notes>
        <p>
          {t(
            "Marca solo las que tengas enteras fuera: si repartes una moneda entre varias plataformas, el valor no será exacto. Te avisamos en enero y en marzo si te toca. ",
            "Only tick the ones you hold entirely abroad: if you split a coin across several platforms, the value won’t be exact. We’ll let you know in January and March if you need to file. ",
          )}
          <a href={AEAT_721} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-fg underline underline-offset-2">
            {t("El modelo 721 en la Agencia Tributaria", "Form 721 at the Spanish Tax Agency")}
          </a>
        </p>
      </Notes>
    </section>
  );
}

function Status({ view, money, deadline, day }: { view: Model721View; money: (cents: number) => string; deadline: string; day: string }) {
  const { t } = useI18n();
  if (view.status === "gone") {
    return (
      <Notice>
        {view.open
          ? t(
              `Declaraste criptomonedas fuera y a ${day} ya no te quedaba ninguna. Eso también se comunica: te toca presentar el 721 de ${view.year} antes de que acabe el ${deadline}. Cuando lo hagas, borra el último valor declarado.`,
              `You declared crypto held abroad and by ${day} you had none left. That has to be reported too: you need to file the ${view.year} form 721 by the end of ${deadline}. Once you do, clear the last value declared.`,
            )
          : t(
              `Declaraste criptomonedas fuera y ya no te queda ninguna. Eso también se comunica: te tocará presentar el 721 de ${view.year} entre enero y marzo.`,
              `You declared crypto held abroad and you have none left. That has to be reported too: you’ll need to file the ${view.year} form 721 between January and March.`,
            )}
      </Notice>
    );
  }
  if (view.status === "unknown") {
    return (
      <Notice>
        {t("Falta el precio de alguna, así que el total real es mayor y no podemos decirte si te toca. Vuelve a mirar dentro de un rato.", "One of the prices is missing, so the real total is higher and we can’t tell whether you need to file. Check again in a while.")}
      </Notice>
    );
  }
  if (view.status === "file") {
    return (
      <Notice>
        {view.open
          ? t(`Con estos datos te toca presentar el 721 de ${view.year}. El plazo acaba el ${deadline}.`, `Based on this you need to file the ${view.year} form 721. The deadline is ${deadline}.`)
          : t(`Si acabas el año así, te tocará presentar el 721 de ${view.year} entre enero y marzo.`, `If you end the year like this, you’ll need to file the ${view.year} form 721 between January and March.`)}
      </Notice>
    );
  }
  return (
    <Notice tone="success">
      {view.status === "unchanged"
        ? t(`No ha subido más de ${money(INCREASE_CENTS)} desde lo último que declaraste: no hace falta repetirlo si lo sigues teniendo.`, `It hasn’t risen by more than ${money(INCREASE_CENTS)} since your last filing: no need to file again if you still hold it.`)
        : t(`Estás por debajo de ${money(THRESHOLD_CENTS)}: con lo que has marcado no te toca.`, `You’re below ${money(THRESHOLD_CENTS)}: based on what you’ve ticked, you don’t need to file.`)}
    </Notice>
  );
}

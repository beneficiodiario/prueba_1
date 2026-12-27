"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Card, Checkbox, Field } from "@/components/ui";
import { Stat } from "@/features/investor/components/bits";
import { model721Period } from "@/features/investor/model721";
import type { ISODate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { site } from "@/lib/site";
import { form721Result, type Form721Reason } from "../form721";
import { Announcer, AppNote, Waiting } from "./parts";

export function Form721Calculator({ today }: { today: ISODate }) {
  const { t, locale } = useI18n();
  const money = (cents: number) => formatMoney(cents, "EUR", { locale });
  const { year, open } = model721Period(today);

  const [abroad, setAbroad] = useState<number | null>(null);
  const [inSpain, setInSpain] = useState<number | null>(null);
  const [ownWallet, setOwnWallet] = useState<number | null>(null);
  const [cash, setCash] = useState<number | null>(null);
  const [filed, setFiled] = useState(false);
  const [lastDeclared, setLastDeclared] = useState<number | null>(null);
  const [gaveUp, setGaveUp] = useState(false);

  const ready = abroad !== null && (!filed || lastDeclared !== null);
  const result = ready ? form721Result({ abroadCents: abroad, lastDeclaredCents: filed ? lastDeclared : null, gaveUpDeclared: gaveUp }) : null;
  const mustFile = result !== null && result.reasons.length > 0;
  const leftOut = (inSpain ?? 0) + (ownWallet ?? 0) + (cash ?? 0);

  const reasonText: Record<Form721Reason, string> = result
    ? {
        threshold: t(
          `Lo que cuenta pasa de ${money(result.limitCents)}. Tienes que informar de todas esas monedas.`,
          `What counts is over ${money(result.limitCents)}. You need to report all of those coins.`,
        ),
        increase: t(
          `Ha subido más de 20.000 € desde tu última declaración: el límite estaba en ${money(result.limitCents)}.`,
          `It's gone up by more than €20,000 since your last filing: the limit was ${money(result.limitCents)}.`,
        ),
        gone: t(
          "Has dejado de tener monedas que declaraste, y eso también se comunica, aunque el total sea bajo.",
          "You no longer have coins that you declared, and you need to report that too, even if the total is low.",
        ),
      }
    : { threshold: "", increase: "", gone: "" };

  const verdict = mustFile ? t("Sí, te toca presentarlo", "Yes, you need to file") : t("No te toca presentarlo", "You don't need to file");
  const why = !result
    ? []
    : mustFile
      ? result.reasons.map((reason) => reasonText[reason])
      : [
          result.repeat
            ? t(
                `Solo habría que repetirlo si pasaras de ${money(result.limitCents)}, o si dejaras de tener algo de lo que declaraste.`,
                `You'd only need to file again if you went over ${money(result.limitCents)}, or if you no longer had something you declared.`,
              )
            : result.marginCents === 0
              ? t(`Estás justo en ${money(result.limitCents)}, y solo toca si los superas.`, `You're at exactly ${money(result.limitCents)}, and you only file if you go over.`)
              : t(`Te faltan ${money(result.marginCents)} para llegar a ${money(result.limitCents)}, y solo toca si los superas.`, `You're ${money(result.marginCents)} short of ${money(result.limitCents)}, and you only file if you go over.`),
        ];
  const deadline = t(`Del 1 de enero al 31 de marzo de ${year + 1}`, `1 January to 31 March ${year + 1}`);

  return (
    <Card as="section" aria-labelledby="calc-title">
      <h2 id="calc-title" className="font-display text-xl font-bold tracking-tight text-fg">
        {open ? t(`Qué tenías el 31 de diciembre de ${year}`, `What you had on 31 December ${year}`) : t(`Qué tendrás el 31 de diciembre de ${year}`, `What you'll have on 31 December ${year}`)}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        {open
          ? t("Pon lo que valía ese día en euros. Lo que no tengas, déjalo vacío.", "Enter what it was worth that day in euros. Leave blank anything you don't have.")
          : t("Hasta ese día, usa lo que vale hoy para hacerte una idea. Lo que no tengas, déjalo vacío.", "Until then, use today's value to get an idea. Leave blank anything you don't have.")}
      </p>

      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field
          label={t("Criptomonedas en plataformas de fuera de España", "Crypto on platforms outside Spain")}
          hint={t("Esto es lo que cuenta. Si no tienes, pon 0.", "This is what counts. If you have none, enter 0.")}
          className="sm:col-span-2"
        >
          <AmountInput valueCents={abroad} onChangeCents={setAbroad} />
        </Field>
        <Field label={t("Criptomonedas en plataformas españolas", "Crypto on Spanish platforms")} hint={t("No cuenta: ya informan ellas.", "Doesn't count: they already report it.")}>
          <AmountInput valueCents={inSpain} onChangeCents={setInSpain} />
        </Field>
        <Field label={t("Criptomonedas en tu propia wallet", "Crypto in your own wallet")} hint={t("No cuenta si las claves las tienes tú.", "Doesn't count if you hold the keys.")}>
          <AmountInput valueCents={ownWallet} onChangeCents={setOwnWallet} />
        </Field>
        <Field
          label={t("Euros, dólares u otro dinero en plataformas de fuera", "Euros, dollars or other money on foreign platforms")}
          hint={t("No cuenta aquí. Puede contar para el modelo 720.", "Doesn't count here. It may count towards form 720.")}
          className="sm:col-span-2"
        >
          <AmountInput valueCents={cash} onChangeCents={setCash} />
        </Field>
      </div>

      <fieldset className="mt-6 min-w-0 border-t border-line pt-4">
        <legend className="sr-only">{t("Declaraciones anteriores", "Earlier filings")}</legend>
        <Checkbox checked={filed} onCheckedChange={setFiled} label={t("Ya presenté el modelo 721 algún año", "I've filed form 721 before")} />
        {filed && (
          <div className="mt-3 flex flex-col gap-4">
            <Field
              label={t("Valor total que declaraste la última vez", "Total value in your last filing")}
              hint={t("Lo que sumaban todas tus monedas a 31 de diciembre de ese año.", "What all your coins added up to on 31 December of that year.")}
            >
              <AmountInput valueCents={lastDeclared} onChangeCents={setLastDeclared} />
            </Field>
            <Checkbox
              checked={gaveUp}
              onCheckedChange={setGaveUp}
              label={t("Ya no tengo alguna de las monedas que declaré", "I no longer have one of the coins I declared")}
              description={t(
                "No lo marques si con todo lo que sacaste compraste otras criptomonedas que también están fuera y vas a declarar.",
                "Leave it blank if you spent everything you got on other crypto that's also held abroad and that you'll declare.",
              )}
            />
          </div>
        )}
      </fieldset>

      <div className="mt-6" data-testid="form721-result">
        {result ? (
          <div className={cn("rounded-field border p-5", mustFile ? "border-warning/40 bg-warning/10" : "border-success/40 bg-success/10")}>
            <h3 className="font-display text-2xl font-extrabold tracking-tight text-fg">{verdict}</h3>
            {why.map((text) => (
              <p key={text} className="mt-2 text-[15px] leading-relaxed text-fg">
                {text}
              </p>
            ))}
            <dl className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Stat label={t("Cuenta para el 721", "Counts for form 721")}>{money(abroad ?? 0)}</Stat>
              {leftOut > 0 && <Stat label={t("No cuenta", "Doesn't count")}>{money(leftOut)}</Stat>}
            </dl>
            {mustFile && (
              <p className="mt-5 text-[15px] text-fg">
                <strong className="font-semibold">{t("Plazo:", "Deadline:")}</strong> {deadline}.
              </p>
            )}
          </div>
        ) : (
          <Waiting>
            {abroad === null
              ? t("Pon lo que tienes en plataformas de fuera y te decimos si te toca.", "Enter what you have on foreign platforms and we'll tell you if you need to file.")
              : t("Falta el valor de tu última declaración para poder comparar.", "We need the value of your last filing to compare.")}
          </Waiting>
        )}
      </div>

      <AppNote>
        {t(
          `En ${site.name} ves lo que valen hoy tus criptomonedas, también las que guardas en tu propia wallet, sin dar acceso a ellas.`,
          `${site.name} shows what your crypto is worth today, including what's in your own wallet, without giving access to it.`,
        )}
      </AppNote>
      <Announcer text={result ? [verdict, ...why, mustFile ? `${t("Plazo:", "Deadline:")} ${deadline}` : ""].filter(Boolean).join(". ").replaceAll("..", ".") : ""} />
    </Card>
  );
}


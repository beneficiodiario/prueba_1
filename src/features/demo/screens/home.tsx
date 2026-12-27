import { useMemo } from "react";
import { ArrowLeftRight, Plus } from "lucide-react";
import Link from "@/components/host/link";
import { ReferralLink } from "@/components/marketing/referral-link";
import { Card, buttonClasses } from "@/components/ui";
import { SampleHome } from "@/features/onboarding/components/sample-home";
import { summarizeSample } from "@/features/onboarding/sample";
import { routes, site } from "@/lib/site";
import type { ScreenProps } from "./types";

export default function HomeScreen({ state, view: { today, lang, t } }: ScreenProps) {
  const sample = useMemo(() => summarizeSample(state, today, lang), [state, today, lang]);

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] font-extrabold leading-tight sm:text-4xl">{t(`Prueba ${site.name} sin crear cuenta`, `Try ${site.name} without an account`)}</h1>
          <p className="max-w-prose text-fg-muted">
            {t(
              "Son las cuentas de una persona inventada. Cambia de mes, filtra o apunta un gasto: todo pasa en esta página y, al recargar, vuelve al principio.",
              "These are the accounts of a made-up person. Switch months, filter or add an expense: it all happens on this page and, if you reload, it starts over.",
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href={`${routes.transactions}?nuevo=gasto`} className={buttonClasses({})}>
            <Plus aria-hidden strokeWidth={2.6} />
            {t("Apuntar un gasto", "Add an expense")}
          </Link>
          <Link href={routes.transactions} className={buttonClasses({ variant: "secondary" })}>
            <ArrowLeftRight aria-hidden />
            {t("Movimientos", "Transactions")}
          </Link>
        </div>
      </header>

      <SampleHome sample={sample} today={today} lang={lang} links />

      <Card as="section" aria-labelledby="demo-cuenta" radius="blob" padding="lg" className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="demo-cuenta" className="text-xl font-bold">
            {t("Ahora, con lo tuyo", "Now with your own")}
          </h2>
          <p className="mt-1 text-[15px] text-fg-muted">
            {t("Tu cuenta empieza vacía: nada de lo que toques aquí pasa a ella.", "Your account starts empty: nothing you do here carries over to it.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReferralLink href={routes.register} prefetch={false} className={buttonClasses({ size: "lg" })}>
            {t("Crear cuenta gratis", "Create a free account")}
          </ReferralLink>
          <ReferralLink href={routes.home} prefetch={false} className={buttonClasses({ size: "lg", variant: "ghost" })}>
            {t(`Qué es ${site.name}`, `What ${site.name} is`)}
          </ReferralLink>
        </div>
      </Card>
    </div>
  );
}

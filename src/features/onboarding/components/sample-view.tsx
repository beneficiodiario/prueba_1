import Link from "@/components/host/link";
import { Eye, Plus } from "lucide-react";
import { Card, buttonClasses } from "@/components/ui";
import type { ISODate } from "@/lib/dates";
import { i18nFor, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { buildSample } from "../sample";
import { SampleHome } from "./sample-home";

/**
 * El inicio con datos inventados, para ver qué hace la aplicación antes de apuntar nada. No lee ni
 * escribe en la cuenta: las filas no se pueden abrir y el rótulo acompaña siempre a la pantalla.
 */
export function SampleView({ today, lang }: { today: ISODate; lang: Lang }) {
  const { t } = i18nFor(lang);

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <div
        role="note"
        className="sticky top-[calc(var(--safe-top)+64px)] z-20 flex items-center gap-3 rounded-card border border-warning/45 bg-surface py-1.5 pl-4 pr-1.5 shadow-e3 lg:top-4"
      >
        <Eye aria-hidden className="size-5 shrink-0 text-warning-fg" />
        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-fg">
          {t("Datos de ejemplo: no se guardan en tu cuenta", "Sample data: nothing is saved to your account")}
        </p>
        <Link href={routes.app} className={buttonClasses({ variant: "ghost", size: "sm" })}>
          {t("Salir", "Exit")}
        </Link>
      </div>

      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] font-extrabold leading-tight sm:text-4xl">{t("Así se ve con datos", "What it looks like with data")}</h1>
        <p className="max-w-prose text-fg-muted">
          {t("Los importes y los precios de esta pantalla son inventados.", "The amounts and prices on this screen are made up.")}
        </p>
      </header>

      <SampleHome sample={buildSample(today, lang)} today={today} lang={lang} />

      <Card as="section" aria-labelledby="ejemplo-tuyo" radius="blob" padding="lg" className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="ejemplo-tuyo" className="text-xl font-bold">
            {t("Ahora, con lo tuyo", "Now with your own")}
          </h2>
          <p className="mt-1 text-[15px] text-fg-muted">{t("Empieza por lo último que hayas gastado.", "Start with the last thing you spent money on.")}</p>
        </div>
        <Link href={`${routes.transactions}?nuevo=gasto`} className={buttonClasses({ size: "lg" })}>
          <Plus aria-hidden strokeWidth={2.6} />
          {t("Apuntar un gasto", "Add an expense")}
        </Link>
      </Card>
    </div>
  );
}

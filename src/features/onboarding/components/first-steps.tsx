import type { ReactNode } from "react";
import Link from "next/link";
import { Check, Eye, Plus, ScanLine, TrendingUp, Wallet } from "lucide-react";
import { Card, IconTile, ListRow, buttonClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import type { GuideSteps } from "../guide";
import { HideGuideButton } from "./hide-guide-button";

/**
 * «Por dónde empezar». En una cuenta vacía es lo primero del inicio, con una sola acción principal;
 * cuando ya hay algo apuntado encoge, marca lo hecho y deja lo demás como opcional.
 */
export async function FirstSteps({ view, steps }: { view: "start" | "progress"; steps: GuideSteps }) {
  const { t } = await getI18n();
  const start = view === "start";

  return (
    <Card
      as="section"
      aria-labelledby="primeros-pasos"
      radius="blob"
      padding={start ? "lg" : "md"}
      className={cn("flex flex-col", start ? "gap-6 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10" : "gap-3")}
    >
      <div className="flex flex-col gap-5">
        <div>
          <div className="flex items-center justify-between gap-3">
            <h2 id="primeros-pasos" className={cn("font-bold", start ? "text-2xl" : "text-xl")}>
              {t("Por dónde empezar", "Where to start")}
            </h2>
            <HideGuideButton className="-my-2 -mr-3 shrink-0" />
          </div>
          <p className="mt-1.5 text-[15px] text-fg-muted">
            {steps.expense
              ? t("Lo principal ya está. El resto es opcional.", "The main thing is done. The rest is optional.")
              : t("Apunta lo último que hayas gastado: con el importe y la categoría basta.", "Add the last thing you spent money on: an amount and a category are enough.")}
          </p>
        </div>
        {steps.expense ? null : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href={`${routes.transactions}?nuevo=gasto`} className={buttonClasses({ size: "lg" })}>
              <Plus aria-hidden strokeWidth={2.6} />
              {t("Apuntar un gasto", "Add an expense")}
            </Link>
            {start ? (
              <Link href={routes.sample} className={cn(buttonClasses({ variant: "ghost", size: "lg" }), "max-sm:h-12")}>
                <Eye aria-hidden />
                {t("Ver un ejemplo", "See an example")}
              </Link>
            ) : null}
          </div>
        )}
      </div>

      <ul className={cn("-mx-3 [&>li]:min-w-0", start ? "border-t border-line/80 pt-3 lg:mx-0 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0" : "sm:grid sm:grid-cols-3")}>
        <li>
          {steps.expense ? (
            <DoneRow title={t("Primer gasto apuntado", "First expense added")} />
          ) : (
            <StepRow
              href={routes.scan}
              icon={<ScanLine />}
              color="var(--brand-500)"
              title={t("Escanear ticket", "Scan receipt")}
              hint={t("Haz una foto y se rellena solo", "Take a photo and it fills itself in")}
            />
          )}
        </li>
        <li>
          {steps.investment ? (
            <DoneRow title={t("Primera inversión añadida", "First investment added")} />
          ) : (
            <StepRow
              href={`${routes.investments}?nueva=1`}
              icon={<TrendingUp />}
              color="var(--info)"
              title={t("Añadir una inversión", "Add an investment")}
              hint={t("Y mira cuánto vale hoy", "And see what it's worth today")}
            />
          )}
        </li>
        <li>
          {steps.wallet ? (
            <DoneRow title={t("Primera wallet conectada", "First wallet connected")} />
          ) : (
            <StepRow
              href={`${routes.wallets}?nueva=1`}
              icon={<Wallet />}
              color="var(--warning)"
              title={t("Conectar una wallet", "Connect a wallet")}
              hint={t("Solo con tu dirección pública", "Just your public address")}
            />
          )}
        </li>
      </ul>
    </Card>
  );
}

function StepRow({ href, icon, color, title, hint }: { href: string; icon: ReactNode; color: string; title: string; hint: string }) {
  return <ListRow href={href} leading={<IconTile icon={icon} color={color} size="sm" />} title={title} subtitle={hint} chevron className="rounded-btn px-3" />;
}

function DoneRow({ title }: { title: string }) {
  return <ListRow leading={<IconTile icon={<Check strokeWidth={3} />} color="var(--success)" size="sm" />} title={title} className="px-3" />;
}

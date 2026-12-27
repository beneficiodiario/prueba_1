"use client";

import { useState } from "react";
import { useAllows } from "@/components/host/host";
import Link from "@/components/host/link";
import { ChevronRight, Coins, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, IconTile } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { formatMoney } from "@/lib/money";
import { addPaymentAction } from "../../actions";
import { INCOME_PATH } from "../../types";
import type { PaymentView } from "../calc";
import type { PayingAsset } from "./payment-form";
import { Payments } from "./payments";

/** Cobros de una inversión, en su ficha. */
export function IncomeSection({ asset, payments, accounts }: { asset: PayingAsset; payments: PaymentView[]; accounts: AccountOption[] }) {
  const { t } = useI18n();
  const allows = useAllows();
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby="income-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <h2 id="income-title" className="font-display text-xl font-bold tracking-tight text-fg">
          {t("Dividendos e intereses", "Dividends and interest")}
        </h2>
        <Button variant="secondary" size="sm" onClick={() => allows(addPaymentAction) && setAdding(true)} leftIcon={<Plus />}>
          {t("Apuntar cobro", "Record payment")}
        </Button>
      </div>
      {payments.length === 0 && <p className="px-1 text-sm text-fg-muted">{t("Aún no has apuntado ningún cobro de esta inversión.", "You haven’t recorded any payments from this investment yet.")}</p>}
      <Payments payments={payments} assets={[asset]} accounts={accounts} adding={adding} onAddingChange={setAdding} />
    </section>
  );
}

/** Lo que hace falta de los cobros en la pantalla de la cartera. */
export interface IncomeSummary {
  year: string;
  yearNetCents: number;
  totalNetCents: number;
}

/** Acceso a los cobros desde la cartera, con lo cobrado este año. */
export function IncomeCard({ summary, currency }: { summary: IncomeSummary; currency: string }) {
  const { t, locale } = useI18n();
  return (
    <Card as="section" interactive padding="none" aria-label={t("Dividendos e intereses", "Dividends and interest")}>
      <Link href={INCOME_PATH} className="flex min-h-[72px] items-center gap-3 rounded-[inherit] px-4 py-3">
        <IconTile icon={<Coins />} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-fg">{t("Dividendos e intereses", "Dividends and interest")}</span>
          <span className="block text-sm text-fg-muted">
            {summary.totalNetCents > 0
              ? t(`${formatMoney(summary.yearNetCents, currency, { locale })} netos en ${summary.year}`, `${formatMoney(summary.yearNetCents, currency, { locale })} net in ${summary.year}`)
              : t("Apunta lo que cobras y lo que te retienen", "Record what you’re paid and the tax withheld")}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-fg-subtle" />
      </Link>
    </Card>
  );
}

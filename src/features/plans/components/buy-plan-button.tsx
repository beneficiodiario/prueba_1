"use client";

import { useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, toast } from "@/components/ui";
import { startPlanPurchaseAction } from "../actions";

/** Abre la página de pago de Stripe para comprar o renovar Investor. */
export function BuyPlanButton({ label }: { label: string }) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const buy = () =>
    startTransition(async () => {
      const result = await startPlanPurchaseAction({ kind: "investor" });
      if (result.ok) window.location.assign(result.data.url);
      else toast.error(result.error);
    });
  return (
    <div className="flex flex-col gap-2">
      <Button size="lg" fullWidth loading={pending} onClick={buy}>
        {label}
      </Button>
      <p className="text-center text-[13px] text-fg-subtle">{t("Un solo pago. No se renueva solo.", "One payment. It doesn’t renew itself.")}</p>
    </div>
  );
}

"use client";

import { useOptimistic, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { useI18n } from "@/components/i18n/provider";
import { toast } from "@/components/ui";
import { currencyName } from "@/lib/money";
import { updateBaseCurrencyAction } from "./actions";

/** Cambio de la moneda principal, para Ajustes y para el inicio. Si falla, vuelve sola a la que había. */
export function useBaseCurrency(baseCurrency: string) {
  const { t, lang } = useI18n();
  const [currency, setCurrency] = useOptimistic(baseCurrency);
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    startTransition(async () => {
      setCurrency(next);
      try {
        const result = await updateBaseCurrencyAction({ baseCurrency: next });
        if (result.ok) toast.success(`${t("Moneda principal", "Main currency")}: ${currencyName(result.data.baseCurrency, lang)}`);
        else toast.error(result.error);
      } catch (error) {
        // La sesión caducada llega como redirección y tiene que seguir su camino; sin conexión, basta con avisar.
        unstable_rethrow(error);
        toast.error(t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again."));
      }
    });
  }

  return { currency, pending, change };
}

"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Sheet, toast } from "@/components/ui";
import { routes } from "@/lib/site";
import type { PushChannels } from "../catalog";
import { enablePush, postponePush, pushSettled } from "../push-client";
import { problemText } from "./problem-text";

/** Margen para que se vea la pantalla antes de preguntar, y cada cuánto se reintenta si hay otra cosa abierta. */
const OFFER_DELAY_MS = 1500;

export interface PushOfferProps {
  support: "web" | "android";
  channels: PushChannels;
  account: string;
}

/**
 * Propone activar los avisos al entrar. Hace falta un toque: es el consentimiento, y sin él Safari no
 * deja ni preguntar. En Ajustes no sale, porque allí está el interruptor.
 */
export function PushOffer({ support, channels, account }: PushOfferProps) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const settled = pushSettled(account);
      // Nunca encima de un formulario a medias.
      if (!settled && (window.location.pathname === routes.settings || document.querySelector('[role="dialog"]'))) return;
      window.clearInterval(timer);
      setOpen(!settled);
    }, OFFER_DELAY_MS);
    return () => window.clearInterval(timer);
  }, [account]);

  function postpone() {
    postponePush(account);
    setOpen(false);
  }

  async function accept() {
    setBusy(true);
    setProblem(null);
    const result = await enablePush({ support, publicKey: channels.web, account, lang, channelName: t("Avisos", "Notifications") });
    setBusy(false);
    if (result.ok) {
      setOpen(false);
      toast.success(t("Avisos activados en este dispositivo", "Notifications turned on for this device"));
    } else if (result.problem === "denied") {
      postpone();
      toast.info(t("Avisos sin activar", "Notifications are off"), { description: t("Puedes activarlos cuando quieras en Ajustes.", "You can turn them on at any time in Settings.") });
    } else setProblem(result.message ?? problemText(result.problem, support, t));
  }

  return (
    <Sheet
      open={open}
      onClose={busy ? () => undefined : postpone}
      title={t("Activa los avisos", "Turn on notifications")}
      description={t(
        "Cargos, cuentas compartidas, gastos divididos, presupuestos, resúmenes, recordatorios y novedades de Velora. Nunca llevan importes ni saldos, y puedes apagarlos cuando quieras en Ajustes.",
        "Payments, shared accounts, split bills, budgets, summaries, reminders and Velora news. They never include amounts or balances, and you can turn them off at any time in Settings.",
      )}
      footer={
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm leading-relaxed text-danger-fg [&:not(:empty)]:mb-2">
            {problem}
          </p>
          <Button fullWidth onClick={() => void accept()} loading={busy} data-autofocus="">
            {t("Activar avisos", "Turn on notifications")}
          </Button>
          <Button variant="ghost" fullWidth onClick={postpone} disabled={busy}>
            {t("Ahora no", "Not now")}
          </Button>
        </div>
      }
    />
  );
}

"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { ScanLine, Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconTile, ListGroup, Switch, toast } from "@/components/ui";
import { routes } from "@/lib/site";
import { updateAiConsentAction } from "./actions";

export interface AiSectionProps {
  available: boolean;
  consent: boolean;
}

/** Lectura de tickets: consentimiento para usar IA (solo si el servidor la ofrece). */
export function AiSection({ available, consent }: AiSectionProps) {
  const [enabled, setEnabled] = useState(consent);
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const titleId = useId();
  const descId = useId();

  function toggle(next: boolean) {
    setEnabled(next);
    startTransition(async () => {
      const result = await updateAiConsentAction({ aiOcrConsent: next });
      if (result.ok) {
        toast.success(next ? t("Lectura con IA activada", "AI reading turned on") : t("Lectura con IA desactivada", "AI reading turned off"), {
          description: next ? undefined : t("Los tickets se leerán solo en tu dispositivo.", "Receipts will only be read on your device."),
        });
      } else {
        setEnabled(!next);
        toast.error(result.error);
      }
    });
  }

  return (
    <section aria-labelledby="ajustes-tickets" className="flex flex-col gap-3">
      <h2 id="ajustes-tickets" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Lectura de tickets", "Receipt reading")}
      </h2>
      <ListGroup>
        {available ? (
          <div className="flex items-start gap-3 px-4 py-4">
            <IconTile icon={Sparkles} size="sm" />
            <div className="min-w-0 flex-1">
              <p id={titleId} className="text-[15px] font-medium text-fg">
                {t("Mejorar la lectura con IA", "Improve reading with AI")}
              </p>
              <p id={descId} className="mt-1 text-sm leading-relaxed text-fg-muted">
                {t(
                  "Si lo activas, la foto del ticket se envía a Anthropic (Claude) para leer comercio, fecha, importe e IVA con más precisión. Si lo desactivas, todo se queda en tu dispositivo.",
                  "If you turn it on, the receipt photo is sent to Anthropic (Claude) to read the merchant, date, amount and VAT more accurately. If you turn it off, everything stays on your device.",
                )}{" "}
                <Link href={routes.legal.privacy} className="font-medium text-brand-fg underline underline-offset-2">
                  {t("Política de privacidad", "Privacy policy")}
                </Link>
              </p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={toggle}
              disabled={pending}
              aria-labelledby={titleId}
              className="mt-0.5"
            />
            <span className="sr-only" id={`${descId}-live`} aria-live="polite">
              {pending ? t("Guardando…", "Saving…") : ""}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3 px-4 py-4">
            <IconTile icon={ScanLine} size="sm" />
            <p className="text-sm leading-relaxed text-fg-muted">
              {t("Los tickets se leen en tu dispositivo, sin enviar la foto a servicios externos.", "Receipts are read on your device, without sending the photo to external services.")}
            </p>
          </div>
        )}
      </ListGroup>
    </section>
  );
}

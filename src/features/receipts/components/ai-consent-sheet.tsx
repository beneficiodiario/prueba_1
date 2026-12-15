"use client";

import { ImageUp, ShieldCheck, Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Sheet } from "@/components/ui";

interface AiConsentSheetProps {
  open: boolean;
  onClose: () => void;
  onAccept: () => void;
  loading: boolean;
}

/** Consentimiento expreso antes de enviar la foto a un servicio de IA. */
export function AiConsentSheet({ open, onClose, onAccept, loading }: AiConsentSheetProps) {
  const { t } = useI18n();
  return (
    <Sheet
      open={open}
      onClose={loading ? () => {} : onClose}
      title={t("¿Mejorar la lectura con IA?", "Improve reading with AI?")}
      description={t(
        "Si aceptas, mejoraremos este ticket y, a partir de ahora, los que no se lean bien en tu dispositivo. Puedes retirar el permiso cuando quieras en Ajustes.",
        "If you accept, we’ll improve this receipt and, from now on, any that aren’t read well on your device. You can withdraw permission at any time in Settings.",
      )}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={loading} data-autofocus="">
            {t("Ahora no", "Not now")}
          </Button>
          <Button onClick={onAccept} loading={loading} leftIcon={<Sparkles aria-hidden />}>
            {t("Aceptar y mejorar", "Accept and improve")}
          </Button>
        </div>
      }
    >
      <ul className="flex flex-col gap-4 text-[15px]">
        <li className="flex gap-3">
          <ImageUp aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
          <span>
            <strong className="font-semibold text-fg">{t("Qué se envía:", "What we send:")}</strong>{" "}
            <span className="text-fg-muted">
              {t(
                "solo la foto del ticket, reducida y sin datos de ubicación ni del móvil.",
                "only the receipt photo, reduced in size and with no location or phone data.",
              )}
            </span>
          </span>
        </li>
        <li className="flex gap-3">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
          <span>
            <strong className="font-semibold text-fg">{t("A quién:", "Who to:")}</strong>{" "}
            <span className="text-fg-muted">
              {t(
                "a Anthropic, que la procesa con su modelo Claude para extraer el importe, la fecha y el comercio.",
                "Anthropic, which processes it with its Claude model to extract the amount, date and merchant.",
              )}
            </span>
          </span>
        </li>
        <li className="flex gap-3">
          <Sparkles aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
          <span>
            <strong className="font-semibold text-fg">{t("Para qué:", "Why:")}</strong>{" "}
            <span className="text-fg-muted">
              {t(
                "leer mejor tickets arrugados, borrosos o con poca luz. Si no aceptas, la lectura seguirá haciéndose en tu dispositivo.",
                "to read crumpled, blurry or badly lit receipts better. If you don’t accept, receipts will still be read on your device.",
              )}
            </span>
          </span>
        </li>
      </ul>
    </Sheet>
  );
}

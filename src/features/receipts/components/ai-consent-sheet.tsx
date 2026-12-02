"use client";

import { ImageUp, ShieldCheck, Sparkles } from "lucide-react";
import { Button, Sheet } from "@/components/ui";

interface AiConsentSheetProps {
  open: boolean;
  onClose: () => void;
  onAccept: () => void;
  loading: boolean;
}

/** Consentimiento expreso antes de enviar la foto a un servicio de IA. */
export function AiConsentSheet({ open, onClose, onAccept, loading }: AiConsentSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={loading ? () => {} : onClose}
      title="¿Mejorar la lectura con IA?"
      description="Si aceptas, mejoraremos este ticket y, a partir de ahora, los que no se lean bien en tu dispositivo. Puedes retirar el permiso cuando quieras en Ajustes."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={loading} data-autofocus="">
            Ahora no
          </Button>
          <Button onClick={onAccept} loading={loading} leftIcon={<Sparkles aria-hidden />}>
            Aceptar y mejorar
          </Button>
        </div>
      }
    >
      <ul className="flex flex-col gap-4 text-[15px]">
        <li className="flex gap-3">
          <ImageUp aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
          <span>
            <strong className="font-semibold text-fg">Qué se envía:</strong>{" "}
            <span className="text-fg-muted">solo la foto del ticket, reducida y sin datos de ubicación ni del móvil.</span>
          </span>
        </li>
        <li className="flex gap-3">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
          <span>
            <strong className="font-semibold text-fg">A quién:</strong>{" "}
            <span className="text-fg-muted">a Anthropic, que la procesa con su modelo Claude para extraer el importe, la fecha y el comercio.</span>
          </span>
        </li>
        <li className="flex gap-3">
          <Sparkles aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-fg" />
          <span>
            <strong className="font-semibold text-fg">Para qué:</strong>{" "}
            <span className="text-fg-muted">leer mejor tickets arrugados, borrosos o con poca luz. Si no aceptas, la lectura seguirá haciéndose en tu dispositivo.</span>
          </span>
        </li>
      </ul>
    </Sheet>
  );
}

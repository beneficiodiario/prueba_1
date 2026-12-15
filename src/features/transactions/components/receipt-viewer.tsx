"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { EmptyState, Sheet, Spinner } from "@/components/ui";

export function receiptImageUrl(receiptId: string): string {
  return `/api/receipts/${encodeURIComponent(receiptId)}/image`;
}

/** Visor de la foto del ticket en una hoja; si la imagen no carga, lo dice con calma. */
export function ReceiptViewer({ receiptId, open, onClose }: { receiptId: string; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet open={open} onClose={onClose} title={t("Ticket", "Receipt")} size="lg">
      {/* Se remonta en cada apertura para reintentar la carga. */}
      {open && <ReceiptImage key={receiptId} src={receiptImageUrl(receiptId)} />}
    </Sheet>
  );
}

function ReceiptImage({ src }: { src: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  if (state === "error") {
    return (
      <EmptyState
        icon={<ImageOff />}
        title={t("No podemos mostrar el ticket", "We can't show this receipt")}
        description={t("Puede que la imagen se haya borrado o que no haya conexión. Los datos del movimiento siguen guardados.", "The image may have been deleted, or you may be offline. The transaction details are still saved.")}
      />
    );
  }

  return (
    <div className="relative grid min-h-64 place-items-center overflow-hidden rounded-card bg-surface-sunken">
      {state === "loading" && (
        <span className="absolute inset-0 grid place-items-center text-fg-muted" aria-live="polite">
          <Spinner label={t("Cargando ticket", "Loading receipt")} />
        </span>
      )}
      {/* Imagen privada servida por la API con sesión: no pasa por el optimizador de imágenes. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={t("Foto del ticket", "Photo of the receipt")}
        onLoad={() => setState("ready")}
        onError={() => setState("error")}
        className={state === "ready" ? "h-auto max-h-[75dvh] w-full object-contain" : "h-0 w-0 opacity-0"}
      />
    </div>
  );
}

"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { ScanLine, Sparkles } from "lucide-react";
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
  const [pending, startTransition] = useTransition();
  const titleId = useId();
  const descId = useId();

  function toggle(next: boolean) {
    setEnabled(next);
    startTransition(async () => {
      const result = await updateAiConsentAction({ aiOcrConsent: next });
      if (result.ok) {
        toast.success(next ? "Lectura con IA activada" : "Lectura con IA desactivada", {
          description: next ? undefined : "Los tickets se leerán solo en tu dispositivo.",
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
        Lectura de tickets
      </h2>
      <ListGroup>
        {available ? (
          <div className="flex items-start gap-3 px-4 py-4">
            <IconTile icon={Sparkles} size="sm" />
            <div className="min-w-0 flex-1">
              <p id={titleId} className="text-[15px] font-medium text-fg">
                Mejorar la lectura con IA
              </p>
              <p id={descId} className="mt-1 text-sm leading-relaxed text-fg-muted">
                Si lo activas, la foto del ticket se envía a Anthropic (Claude) para leer comercio, fecha, importe e
                IVA con más precisión. Si lo desactivas, todo se queda en tu dispositivo.{" "}
                <Link href={routes.legal.privacy} className="font-medium text-brand-fg underline underline-offset-2">
                  Política de privacidad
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
              {pending ? "Guardando…" : ""}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3 px-4 py-4">
            <IconTile icon={ScanLine} size="sm" />
            <p className="text-sm leading-relaxed text-fg-muted">
              Los tickets se leen en tu dispositivo, sin enviar la foto a servicios externos.
            </p>
          </div>
        )}
      </ListGroup>
    </section>
  );
}

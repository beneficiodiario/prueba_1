"use client";

import { useState } from "react";
import { Smartphone } from "lucide-react";
import { IosInstallSheet, useInstallPrompt } from "@/components/pwa";
import { IconTile, ListGroup, ListRow, toast } from "@/components/ui";
import { site } from "@/lib/site";

/**
 * "Instalar la app": aparece solo cuando el dispositivo puede instalarla
 * (Android/escritorio con Chromium, o Safari en iOS) y aún no está instalada.
 */
export function InstallSection() {
  const { kind, installed, install } = useInstallPrompt();
  const [iosOpen, setIosOpen] = useState(false);

  if (installed || kind === null) return null;

  async function onInstall() {
    if (kind === "ios") {
      setIosOpen(true);
      return;
    }
    const outcome = await install();
    if (outcome === "accepted") toast.success(`${site.name} se ha instalado en este dispositivo`);
    else if (outcome === "unavailable") toast.info("Usa el menú del navegador y elige «Instalar aplicación»");
  }

  return (
    <section aria-labelledby="ajustes-instalar" className="flex flex-col gap-3">
      <h2 id="ajustes-instalar" className="px-1 text-sm font-semibold text-fg-muted">
        Aplicación
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={Smartphone} size="sm" color="var(--brand-500)" />}
          title="Instalar la app"
          subtitle="Ábrela desde la pantalla de inicio, a pantalla completa y sin barra del navegador."
          onClick={() => void onInstall()}
          chevron
        />
      </ListGroup>
      <IosInstallSheet open={iosOpen} onClose={() => setIosOpen(false)} />
    </section>
  );
}

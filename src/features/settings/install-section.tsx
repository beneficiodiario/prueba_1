"use client";

import { useState } from "react";
import { Smartphone } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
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
  const { t } = useI18n();

  if (installed || kind === null) return null;

  async function onInstall() {
    if (kind === "ios") {
      setIosOpen(true);
      return;
    }
    const outcome = await install();
    if (outcome === "accepted") toast.success(t(`${site.name} se ha instalado en este dispositivo`, `${site.name} has been installed on this device`));
    else if (outcome === "unavailable") toast.info(t("Usa el menú del navegador y elige «Instalar aplicación»", "Open the browser menu and choose “Install app”"));
  }

  return (
    <section aria-labelledby="ajustes-instalar" className="flex flex-col gap-3">
      <h2 id="ajustes-instalar" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Aplicación", "App")}
      </h2>
      <ListGroup>
        <ListRow
          leading={<IconTile icon={Smartphone} size="sm" color="var(--brand-500)" />}
          title={t("Instalar la app", "Install the app")}
          subtitle={t("Ábrela desde la pantalla de inicio, a pantalla completa y sin barra del navegador.", "Open it from your Home Screen, full screen and without the browser bar.")}
          onClick={() => void onInstall()}
          chevron
        />
      </ListGroup>
      <IosInstallSheet open={iosOpen} onClose={() => setIosOpen(false)} />
    </section>
  );
}

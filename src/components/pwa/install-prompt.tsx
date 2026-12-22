"use client";

import { AnimatePresence, motion } from "motion/react";
import { Share, SquarePlus, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { routes, site } from "@/lib/site";
import { readDismissal, saveDismissal } from "./dismissal";
import { useInstallPrompt } from "./hooks";

/** Espera tras entrar en la app antes de invitar a instalar (nunca en el primer pintado). */
const SHOW_DELAY_MS = 6000;

export interface IosInstallSheetProps {
  open: boolean;
  onClose: () => void;
}

function Step({ index, icon, children }: { index: number; icon: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <li className="flex items-center gap-3.5 rounded-card bg-surface-sunken/70 p-3">
      <span
        aria-hidden
        className="squircle grid size-11 shrink-0 place-items-center bg-surface text-brand-fg shadow-e1 [&_svg]:size-5"
      >
        {icon}
      </span>
      <p className="min-w-0 flex-1 text-[15px] leading-snug text-fg">
        <span className="sr-only">
          {t("Paso", "Step")} {index}:{" "}
        </span>
        {children}
      </p>
    </li>
  );
}

/** Pasos reales para añadir Velora a la pantalla de inicio en Safari de iOS. */
export function IosInstallSheet({ open, onClose }: IosInstallSheetProps) {
  const { t } = useI18n();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(`Instala ${site.name} en tu iPhone`, `Install ${site.name} on your iPhone`)}
      description={t("Tres toques en Safari y la tendrás en tu pantalla de inicio, a pantalla completa.", "Three taps in Safari and you'll have it on your Home Screen, in full screen.")}
      footer={
        <Button fullWidth onClick={onClose} data-autofocus="">
          {t("Entendido", "Got it")}
        </Button>
      }
    >
      <ol className="flex flex-col gap-2.5">
        <Step index={1} icon={<Share />}>
          {t("Toca el botón", "Tap the")} <strong className="font-semibold">{t("Compartir", "Share")}</strong>{" "}
          {t("en la barra de Safari.", "button in the Safari toolbar.")}
        </Step>
        <Step index={2} icon={<SquarePlus />}>
          {t("Desliza y elige", "Scroll and choose")}{" "}
          <strong className="font-semibold">{t("Añadir a pantalla de inicio", "Add to Home Screen")}</strong>.
        </Step>
        <Step
          index={3}
          icon={<span className="font-display text-[13px] font-bold tracking-tight">{t("Añadir", "Add")}</span>}
        >
          {t("Pulsa", "Tap")} <strong className="font-semibold">{t("Añadir", "Add")}</strong>{" "}
          {t("arriba a la derecha. Listo.", "at the top right. Done.")}
        </Step>
      </ol>
    </Sheet>
  );
}

/**
 * Invitación discreta a instalar la app. Solo dentro de /app, unos segundos
 * después de entrar, si el navegador lo permite, si no está ya instalada (ni
 * es la app nativa) y si no se descartó en los últimos 30 días.
 */
export function InstallPrompt() {
  const { t } = useI18n();
  const { kind, platform, install } = useInstallPrompt();
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [iosOpen, setIosOpen] = useState(false);

  const inApp = pathname === routes.app || pathname.startsWith(`${routes.app}/`);

  useEffect(() => {
    if (!inApp || !kind) return;
    const timer = window.setTimeout(() => {
      setDismissed(readDismissal());
      setReady(true);
    }, SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [inApp, kind]);

  const visible = ready && inApp && kind !== null && !dismissed && !iosOpen;

  const dismiss = () => {
    saveDismissal();
    setDismissed(true);
  };

  const onInstall = async () => {
    if (kind === "ios") {
      setIosOpen(true);
      return;
    }
    const outcome = await install();
    if (outcome === "accepted") {
      setDismissed(true);
      toast.success(t(`${site.name} se está instalando`, `${site.name} is installing`), { description: t("La encontrarás junto a tus otras apps.", "You'll find it with your other apps.") });
    } else {
      dismiss();
    }
  };

  const where = platform.mobile ? t("en tu móvil", "on your phone") : t("en tu ordenador", "on your computer");

  return (
    <>
      <AnimatePresence>
        {visible && (
          <motion.aside
            key="install"
            aria-labelledby="pwa-install-title"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 32, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97, transition: { duration: 0.2 } }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className={cn(
              "glass fixed inset-x-0 z-40 mx-auto w-[calc(100%-2rem)] max-w-sm rounded-blob p-4 shadow-e4",
              // Por encima de la barra de pestañas y del botón central, que sobresale 28 px.
              "bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+44px)]",
              "sm:inset-x-auto sm:right-6 sm:w-96 lg:bottom-6",
            )}
          >
            <div className="flex items-start gap-3.5">
              <LogoMark size={48} className="drop-shadow-[0_10px_18px_rgb(0_180_216/0.35)]" />
              <div className="min-w-0 flex-1 pt-0.5">
                <h2 id="pwa-install-title" className="font-display text-[17px] font-bold leading-tight text-fg">
                  {t("Instala", "Install")} {site.name} {where}
                </h2>
                <p className="mt-1 text-sm leading-snug text-fg-muted">
                  {t("Ábrela desde tu pantalla de inicio, a pantalla completa y más rápida.", "Open it from your Home Screen, full screen and faster.")}
                </p>
              </div>
              <button
                type="button"
                aria-label={t("Cerrar invitación", "Dismiss")}
                onClick={dismiss}
                className="-mr-1.5 -mt-1.5 grid size-10 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-surface-sunken hover:text-fg"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
            <div className="mt-3.5 flex gap-2">
              <Button variant="ghost" size="sm" onClick={dismiss} className="flex-1">
                {t("Ahora no", "Not now")}
              </Button>
              <Button size="sm" onClick={onInstall} className="flex-1">
                {t("Instalar", "Install")}
              </Button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      <IosInstallSheet
        open={iosOpen}
        onClose={() => {
          setIosOpen(false);
          dismiss();
        }}
      />
    </>
  );
}

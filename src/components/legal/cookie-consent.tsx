"use client";

import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Cookie } from "lucide-react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { useInApp } from "@/components/shell/use-in-app";
import { Button, Sheet, Switch } from "@/components/ui";
import { routes } from "@/lib/site";
import {
  CONSENT_CHANGE_EVENT,
  CONSENT_OPEN_EVENT,
  CONSENT_STORAGE_KEY,
  createConsent,
  parseConsent,
  serializeConsent,
  type ConsentStorage,
  type CookieConsentState,
} from "./consent-store";

declare global {
  interface Window {
    /** Mensaje de consentimiento de los anuncios; lo define su script. */
    googlefc?: { callbackQueue?: unknown[]; showRevocationMessage?: () => void };
  }
}

/** Copia en memoria por si el navegador bloquea localStorage (modo privado estricto). */
let memoryRaw: string | null = null;

function storage(): ConsentStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(): string | null {
  const s = storage();
  if (!s) return memoryRaw;
  try {
    return s.getItem(CONSENT_STORAGE_KEY) ?? memoryRaw;
  } catch {
    return memoryRaw;
  }
}

function subscribe(callback: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === CONSENT_STORAGE_KEY) callback();
  };
  window.addEventListener(CONSENT_CHANGE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

/** Guarda la decisión y avisa a todos los componentes suscritos. */
export function saveCookieConsent(analytics: boolean): CookieConsentState {
  const state = createConsent(analytics);
  const raw = serializeConsent(state);
  memoryRaw = raw;
  try {
    storage()?.setItem(CONSENT_STORAGE_KEY, raw);
  } catch {
    /* se mantiene solo en memoria durante esta visita */
  }
  window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  return state;
}

/** Abre el panel de preferencias de cookies desde cualquier parte (p. ej. el pie de página). */
export function openCookiePreferences(): void {
  window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));
}

export interface UseCookieConsent {
  /** Decisión guardada, o `null` si aún no ha decidido. */
  consent: CookieConsentState | null;
  /** `false` durante el render del servidor y la hidratación. */
  ready: boolean;
  /** `true` solo si ha aceptado la categoría de analítica. */
  analyticsAllowed: boolean;
  save: (analytics: boolean) => CookieConsentState;
  openPreferences: () => void;
}

/** Estado de las preferencias de cookies de este dispositivo. */
export function useCookieConsent(): UseCookieConsent {
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, readRaw, () => undefined);
  const consent = useMemo(() => (raw === undefined ? null : parseConsent(raw)), [raw]);
  return {
    consent,
    ready: raw !== undefined,
    analyticsAllowed: consent?.analytics === true,
    save: saveCookieConsent,
    openPreferences: openCookiePreferences,
  };
}

/** Vuelve a abrir el mensaje de los anuncios. La cola espera a que su script esté listo. */
function openAdChoices(): void {
  const fc = (window.googlefc ??= {});
  (fc.callbackQueue ??= []).push({ CONSENT_API_READY: () => fc.showRevocationMessage?.() });
}

const EXPO = [0.16, 1, 0.3, 1] as const;

/**
 * Aviso informativo de cookies (no bloquea la navegación) + panel de preferencias.
 * Hoy solo existen la cookie técnica de la sesión y la del idioma elegido; la categoría de analítica se ofrece
 * desactivada y se guarda, pero no activa nada.
 *
 * `withAds`: esta página es una guía con anuncios. Ahí pregunta el mensaje certificado de la red
 * publicitaria, así que el aviso propio no sale (serían dos) y el panel añade cómo cambiar esa elección.
 */
export function CookieConsent({ withAds = false }: { withAds?: boolean }) {
  const { t } = useI18n();
  const { consent, ready, save } = useCookieConsent();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const noticeTitleId = useId();
  const analyticsLabelId = useId();
  const analyticsDescId = useId();
  const necessaryLabelId = useId();

  const openPrefs = useCallback(() => {
    setAnalytics(parseConsent(readRaw())?.analytics ?? false);
    setPrefsOpen(true);
  }, []);

  useEffect(() => {
    window.addEventListener(CONSENT_OPEN_EVENT, openPrefs);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, openPrefs);
  }, [openPrefs]);

  const decide = (value: boolean) => {
    save(value);
    setPrefsOpen(false);
  };

  // El aviso es informativo (solo hay cookies necesarias): se muestra en las páginas
  // públicas —por las que se pasa siempre antes de entrar— y no tapa la app en uso.
  // En móvil es una sola fila, para no tapar los botones de entrar y crear cuenta: el detalle está en
  // la política y las preferencias, en el pie.
  // En la demo tampoco: es la aplicación, no usa ninguna cookie y taparía su barra de abajo.
  const inUse = useInApp() || pathname === routes.demo;
  const showNotice = ready && consent === null && !prefsOpen && !inUse && !withAds;

  return (
    <>
      <AnimatePresence>
        {showNotice && (
          <motion.section
            key="cookie-notice"
            role="region"
            aria-labelledby={noticeTitleId}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, transition: { duration: 0.2 } }}
            transition={{ duration: 0.5, delay: reduced ? 0 : 0.8, ease: EXPO }}
            className="glass fixed inset-x-3 bottom-[calc(var(--safe-bottom)+8px)] z-[45] flex items-center gap-3 rounded-card py-2 pl-4 pr-2 shadow-e4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:block sm:w-[400px] sm:rounded-blob sm:p-5"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                aria-hidden
                className="squircle hidden size-10 shrink-0 items-center justify-center bg-brand-500/14 text-brand-fg sm:inline-flex"
              >
                <Cookie className="size-5" strokeWidth={2.1} />
              </span>
              <div className="min-w-0">
                <h2 id={noticeTitleId} className="font-display text-sm font-bold leading-snug text-fg sm:text-base">
                  {t("Solo cookies necesarias", "Only necessary cookies")}
                </h2>
                <p className="text-sm leading-relaxed text-fg-muted sm:mt-1">
                  <span className="hidden sm:inline">
                    {t(
                      "Usamos únicamente las imprescindibles para mantener tu sesión iniciada y recordar tus ajustes, como el idioma. Dentro de la app no hay cookies de publicidad ni analítica de terceros.",
                      "We only use the ones needed to keep you signed in and remember your settings, such as your language. There are no advertising cookies or third-party analytics inside the app.",
                    )}{" "}
                  </span>
                  <Link
                    href={routes.legal.cookies}
                    className="font-medium text-brand-fg underline decoration-brand-500/40 underline-offset-2 hover:decoration-brand-500"
                  >
                    {t("Política de cookies", "Cookie policy")}
                  </Link>
                </p>
              </div>
            </div>
            <div className="shrink-0 sm:mt-4 sm:grid sm:grid-cols-2 sm:gap-2">
              <Button variant="secondary" size="sm" className="max-sm:hidden" onClick={openPrefs}>
                {t("Configurar", "Manage")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => save(false)}>
                {t("Entendido", "Got it")}
              </Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <Sheet
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        title={t("Preferencias de cookies", "Cookie preferences")}
        description={t(
          "Elige qué categorías permites en este dispositivo. Puedes cambiarlo cuando quieras desde el pie de página.",
          "Choose which categories you allow on this device. You can change this at any time from the page footer.",
        )}
        footer={
          <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
            <Button variant="secondary" onClick={() => decide(false)}>
              {t("Rechazar opcionales", "Reject optional")}
            </Button>
            <Button variant="secondary" onClick={() => decide(analytics)}>
              {t("Aceptar seleccionadas", "Accept selected")}
            </Button>
          </div>
        }
      >
        <ul className="flex flex-col gap-3 pb-1">
          <li className="rounded-card border border-line bg-surface-2 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 id={necessaryLabelId} className="font-display text-[15px] font-bold text-fg">
                  {t("Necesarias", "Necessary")}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                  {t(
                    "Mantienen tu sesión iniciada de forma segura y recuerdan el idioma, el tema claro u oscuro, el alto contraste y tu respuesta a este aviso. Sin ellas la aplicación no funciona, por eso siempre están activas.",
                    "They keep you signed in securely and remember your language, the light or dark theme, high contrast and your answer to this notice. The application does not work without them, so they are always on.",
                  )}
                </p>
              </div>
              <Switch checked disabled onCheckedChange={() => undefined} aria-labelledby={necessaryLabelId} />
            </div>
          </li>
          <li className="rounded-card border border-line bg-surface-2 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 id={analyticsLabelId} className="font-display text-[15px] font-bold text-fg">
                  {t("Analíticas", "Analytics")}
                </h3>
                <p id={analyticsDescId} className="mt-1 text-sm leading-relaxed text-fg-muted">
                  {t(
                    "Servirían para medir de forma agregada cómo se usa la web. Hoy no usamos ninguna herramienta de analítica, así que activarla no instala nada. Si algún día la añadimos, te lo preguntaremos de nuevo antes de usarla.",
                    "These would measure, in aggregate, how the website is used. We do not use any analytics tool today, so turning this on does not install anything. If we ever add one, we will ask you again before using it.",
                  )}
                </p>
              </div>
              <Switch
                checked={analytics}
                onCheckedChange={setAnalytics}
                aria-labelledby={analyticsLabelId}
              />
            </div>
          </li>
          {withAds && (
            <li className="rounded-card border border-line bg-surface-2 p-4">
              <h3 className="font-display text-[15px] font-bold text-fg">{t("Publicidad", "Advertising")}</h3>
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                {t(
                  "Esta guía muestra anuncios. Lo que elegiste en su mensaje de consentimiento se cambia aquí.",
                  "This guide shows ads. You can change here what you chose in their consent message.",
                )}
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setPrefsOpen(false);
                  openAdChoices();
                }}
              >
                {t("Cambiar mi elección", "Change my choice")}
              </Button>
            </li>
          )}
        </ul>
        <p className="mt-3 text-sm text-fg-muted">
          {t("Más detalle en la", "More details in the")}{" "}
          <Link
            href={routes.legal.cookies}
            onClick={() => setPrefsOpen(false)}
            className="font-medium text-brand-fg underline decoration-brand-500/40 underline-offset-2 hover:decoration-brand-500"
          >
            {t("política de cookies", "cookie policy")}
          </Link>
          .
        </p>
      </Sheet>
    </>
  );
}

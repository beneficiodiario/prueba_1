/**
 * Preferencias de cookies guardadas en este dispositivo (localStorage).
 * Lógica pura, sin React, para poder probarla y reutilizarla.
 */

export const CONSENT_STORAGE_KEY = "cookie-consent";
/** Evento que avisa a los componentes de que la preferencia ha cambiado. */
export const CONSENT_CHANGE_EVENT = "controldiario:cookie-consent";
/** Evento que pide abrir el panel de preferencias. */
export const CONSENT_OPEN_EVENT = "controldiario:cookie-preferences";

export interface CookieConsentState {
  /** Las cookies necesarias no se pueden desactivar: siempre `true`. */
  necessary: true;
  analytics: boolean;
  /** Momento de la decisión (ISO 8601). */
  decidedAt: string;
}

/** Interfaz mínima de almacenamiento (localStorage o un doble en tests). */
export interface ConsentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Convierte el texto guardado en un estado válido; cualquier cosa rara se trata como "sin decidir". */
export function parseConsent(raw: string | null | undefined): CookieConsentState | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const record = data as Record<string, unknown>;
  if (record.necessary !== true || typeof record.analytics !== "boolean" || typeof record.decidedAt !== "string") {
    return null;
  }
  if (Number.isNaN(Date.parse(record.decidedAt))) return null;
  return { necessary: true, analytics: record.analytics, decidedAt: record.decidedAt };
}

/** Crea el estado que se guarda al decidir. */
export function createConsent(analytics: boolean, now: Date = new Date()): CookieConsentState {
  return { necessary: true, analytics, decidedAt: now.toISOString() };
}

export function serializeConsent(state: CookieConsentState): string {
  return JSON.stringify({ necessary: true, analytics: state.analytics, decidedAt: state.decidedAt });
}

export function readConsent(storage: ConsentStorage | null | undefined): CookieConsentState | null {
  if (!storage) return null;
  try {
    return parseConsent(storage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Guarda la decisión. Devuelve `false` si el almacenamiento no está disponible. */
export function writeConsent(storage: ConsentStorage | null | undefined, state: CookieConsentState): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CONSENT_STORAGE_KEY, serializeConsent(state));
    return true;
  } catch {
    return false;
  }
}

export function clearConsent(storage: ConsentStorage | null | undefined): void {
  try {
    storage?.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

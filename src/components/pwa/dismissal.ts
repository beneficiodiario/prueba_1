/**
 * Recordatorio de "Ahora no" en la invitación a instalar: no se vuelve a
 * mostrar en 30 días. Se guarda solo en este dispositivo (localStorage).
 */

export const INSTALL_DISMISS_KEY = "controldiario:install-dismissed-at";
export const INSTALL_DISMISS_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** ¿Sigue vigente un descarte guardado? Valores corruptos o futuros se ignoran. */
export function isDismissalActive(stored: string | null, now: number, days = INSTALL_DISMISS_DAYS): boolean {
  if (!stored) return false;
  const at = Number(stored);
  if (!Number.isFinite(at) || at <= 0) return false;
  if (at > now + DAY_MS) return false;
  return now - at < days * DAY_MS;
}

export function readDismissal(now = Date.now()): boolean {
  try {
    return isDismissalActive(localStorage.getItem(INSTALL_DISMISS_KEY), now);
  } catch {
    return false;
  }
}

export function saveDismissal(now = Date.now()): void {
  try {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(now));
  } catch {
    /* almacenamiento no disponible: se volverá a ofrecer en la próxima visita */
  }
}

export function clearDismissal(): void {
  try {
    localStorage.removeItem(INSTALL_DISMISS_KEY);
  } catch {
    /* sin almacenamiento: nada que limpiar */
  }
}

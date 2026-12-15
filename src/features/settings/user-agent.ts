/** Descripción legible de un dispositivo a partir de su User-Agent (sin librerías externas). */

import { translator, type Lang } from "@/lib/i18n";

export type DeviceKind = "mobile" | "tablet" | "desktop" | "unknown";

export interface DeviceInfo {
  browser: string | null;
  os: string | null;
  kind: DeviceKind;
  /** "Chrome en Android", "Safari en iPhone", "Dispositivo desconocido"… */
  label: string;
}

function detectBrowser(ua: string): string | null {
  if (/EdgA?\/|Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser\//.test(ua)) return "Samsung Internet";
  if (/Firefox\/|FxiOS\//.test(ua)) return "Firefox";
  if (/CriOS\//.test(ua)) return "Chrome";
  if (/Chrome\/|Chromium\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return "Safari";
  if (/AppleWebKit/.test(ua) && /(iPhone|iPad|iPod)/.test(ua)) return "Safari";
  return null;
}

function detectOs(ua: string): { os: string | null; kind: DeviceKind } {
  if (/iPad/.test(ua)) return { os: "iPad", kind: "tablet" };
  if (/iPhone|iPod/.test(ua)) return { os: "iPhone", kind: "mobile" };
  if (/Android/.test(ua)) return { os: "Android", kind: /Mobile/.test(ua) ? "mobile" : "tablet" };
  if (/CrOS/.test(ua)) return { os: "ChromeOS", kind: "desktop" };
  if (/Windows NT/.test(ua)) return { os: "Windows", kind: "desktop" };
  if (/Mac OS X|Macintosh/.test(ua)) return { os: "macOS", kind: "desktop" };
  if (/Linux/.test(ua)) return { os: "Linux", kind: "desktop" };
  return { os: null, kind: "unknown" };
}

export function parseUserAgent(ua: string | null | undefined, lang: Lang = "es"): DeviceInfo {
  const t = translator(lang);
  const value = (ua ?? "").trim();
  if (!value) return { browser: null, os: null, kind: "unknown", label: t("Dispositivo desconocido", "Unknown device") };
  const browser = detectBrowser(value);
  const { os, kind } = detectOs(value);
  const label = browser && os ? t(`${browser} en ${os}`, `${browser} on ${os}`) : browser ?? os ?? t("Dispositivo desconocido", "Unknown device");
  return { browser, os, kind, label };
}

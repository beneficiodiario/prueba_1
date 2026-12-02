import { describe, expect, it } from "vitest";
import { isDismissalActive, INSTALL_DISMISS_DAYS } from "./dismissal";
import { detectPlatform, shouldRegisterServiceWorker } from "./platform";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101",
  ipadOS:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidCapacitor:
    "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 ControlDiarioApp",
  iosCapacitor:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ControlDiarioApp",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("detectPlatform", () => {
  it("reconoce Safari de iPhone como instalable con los pasos de iOS", () => {
    const p = detectPlatform(UA.iphoneSafari, 5);
    expect(p).toMatchObject({ ios: true, iosSafari: true, android: false, mobile: true, nativeShell: false });
  });

  it("no da los pasos de Safari a otros navegadores de iOS ni a navegadores integrados", () => {
    expect(detectPlatform(UA.iphoneChrome, 5).iosSafari).toBe(false);
    const ig = detectPlatform(UA.iphoneInstagram, 5);
    expect(ig.iosSafari).toBe(false);
    expect(ig.inAppBrowser).toBe(true);
  });

  it("distingue un iPad (iPadOS se presenta como Mac) de un Mac", () => {
    expect(detectPlatform(UA.ipadOS, 5)).toMatchObject({ ios: true, iosSafari: true });
    expect(detectPlatform(UA.ipadOS, 0)).toMatchObject({ ios: false, iosSafari: false, mobile: false });
  });

  it("reconoce Android y escritorio", () => {
    expect(detectPlatform(UA.androidChrome)).toMatchObject({ android: true, ios: false, mobile: true });
    expect(detectPlatform(UA.desktopChrome)).toMatchObject({ android: false, ios: false, mobile: false });
  });

  it("detecta la carcasa nativa de Capacitor por su marca en el user agent", () => {
    expect(detectPlatform(UA.androidCapacitor).nativeShell).toBe(true);
    const ios = detectPlatform(UA.iosCapacitor, 5);
    expect(ios.nativeShell).toBe(true);
    expect(ios.iosSafari).toBe(false);
  });
});

describe("shouldRegisterServiceWorker", () => {
  const base = { supported: true, secureContext: true, enableFlag: undefined };

  it("solo en producción", () => {
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "production" })).toBe(true);
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "development" })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "test" })).toBe(false);
  });

  it("se puede forzar en desarrollo con NEXT_PUBLIC_ENABLE_SW=1", () => {
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "development", enableFlag: "1" })).toBe(true);
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "development", enableFlag: "true" })).toBe(false);
  });

  it("nunca sin soporte o fuera de contexto seguro", () => {
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "production", supported: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...base, nodeEnv: "production", secureContext: false })).toBe(false);
  });
});

describe("isDismissalActive", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.UTC(2026, 11, 2, 12);

  it("respeta la ventana de 30 días", () => {
    expect(INSTALL_DISMISS_DAYS).toBe(30);
    expect(isDismissalActive(String(now - DAY), now)).toBe(true);
    expect(isDismissalActive(String(now - 29 * DAY), now)).toBe(true);
    expect(isDismissalActive(String(now - 30 * DAY), now)).toBe(false);
    expect(isDismissalActive(String(now - 45 * DAY), now)).toBe(false);
  });

  it("ignora valores vacíos, corruptos o del futuro", () => {
    expect(isDismissalActive(null, now)).toBe(false);
    expect(isDismissalActive("", now)).toBe(false);
    expect(isDismissalActive("ayer", now)).toBe(false);
    expect(isDismissalActive("-5", now)).toBe(false);
    expect(isDismissalActive(String(now + 10 * DAY), now)).toBe(false);
  });
});

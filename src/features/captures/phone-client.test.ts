import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PhoneStatus } from "./phone-client";

/** El cliente de verdad con una app de Android de mentira. */

const removeCaptureDeviceAction = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("./actions", () => ({ removeCaptureDeviceAction }));

let native = false;
vi.mock("@/components/pwa/hooks", () => ({ isNativeShell: () => native }));

let available = true;
const OFF: PhoneStatus = { deviceId: null, account: null, access: false, queued: 0, unread: 0 };
let status = OFF;
const disable = vi.fn(async () => {
  status = OFF;
});
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isPluginAvailable: (name: string) => available && name === "PhonePayments" },
  registerPlugin: () => ({ status: async () => status, enable: async () => undefined, disable, openAccessSettings: async () => undefined }),
}));

const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP2A.1; wv) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36";

/** El plugin se busca una vez por visita: cada prueba empieza una nueva. */
async function open(userAgent: string, shell: boolean) {
  vi.resetModules();
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 5 });
  native = shell;
  return import("./phone-client");
}

beforeEach(() => {
  available = true;
  status = { deviceId: "cdv-1", account: "ana", access: true, queued: 0, unread: 0 };
  disable.mockClear();
  removeCaptureDeviceAction.mockClear();
});

describe("qué móvil es", () => {
  it("distingue la app, la app sin esta parte y los navegadores", async () => {
    expect(await (await open(ANDROID, true)).detectPhone()).toBe("app");
    expect(await (await open(ANDROID, false)).detectPhone()).toBe("android");
    expect(await (await open(IPHONE, false)).detectPhone()).toBe("iphone");
    available = false;
    expect(await (await open(ANDROID, true)).detectPhone()).toBe("update-app");
  });

  it("un ordenador no es un móvil", async () => {
    vi.resetModules();
    vi.stubGlobal("navigator", { userAgent: WINDOWS, maxTouchPoints: 0 });
    native = false;
    expect(await (await import("./phone-client")).detectPhone()).toBe("other");
  });

  it("propone el modelo como nombre solo si lo dice el navegador", async () => {
    const { androidModel } = await open(ANDROID, false);
    expect(androidModel(ANDROID)).toBe("Pixel 9");
    expect(androidModel("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36")).toBeNull();
    expect(androidModel(IPHONE)).toBeNull();
  });
});

describe("cambios de cuenta", () => {
  it("si entra otra persona, el móvil deja de mandar pagos a la cuenta anterior", async () => {
    const { syncPhone } = await open(ANDROID, true);
    await syncPhone("ana");
    expect(disable).not.toHaveBeenCalled();
    await syncPhone("luis");
    expect(disable).toHaveBeenCalledOnce();
  });

  it("al cerrar sesión se apaga y se retira del servidor", async () => {
    await (await open(ANDROID, true)).releasePhone();
    expect(removeCaptureDeviceAction).toHaveBeenCalledExactlyOnceWith("cdv-1");
    expect(disable).toHaveBeenCalledOnce();
  });

  it("si el servidor no responde, el móvil se apaga igual y se puede salir", async () => {
    removeCaptureDeviceAction.mockRejectedValueOnce(new Error("sin conexión"));
    await (await open(ANDROID, true)).releasePhone();
    expect(status.deviceId).toBeNull();
  });

  it("en un navegador, o con la captura apagada, no hay nada que retirar", async () => {
    await (await open(IPHONE, false)).releasePhone();
    status = OFF;
    await (await open(ANDROID, true)).releasePhone();
    expect(removeCaptureDeviceAction).not.toHaveBeenCalled();
    expect(disable).not.toHaveBeenCalled();
  });
});

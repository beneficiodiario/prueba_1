import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceState, DeviceSummary } from "./types";

/** El cliente de verdad con una app de mentira que se comporta como DevicePlugin.java. */

let native = true;
let available = true;
vi.mock("@/components/pwa/hooks", () => ({ isNativeShell: () => native }));

const phone = {
  state: undefined as unknown as DeviceState,
  /** Lo que el widget tiene guardado. */
  figures: null as Record<string, string> | null,
  lockError: null as string | null,
};

const plugin = {
  getState: async () => structuredClone(phone.state),
  setLanguage: async ({ lang }: { lang: "es" | "en" }) => void (phone.state.lang = lang),
  setLock: async ({ enabled }: { enabled: boolean }) => {
    if (phone.lockError) throw Object.assign(new Error("no"), { code: phone.lockError });
    phone.state.lock.enabled = enabled;
  },
  setLockDelay: async ({ seconds }: { seconds: number }) => void (phone.state.lock.delaySeconds = seconds),
  setWidgetAmounts: async ({ account, show }: { account: string; show: boolean }) => {
    phone.state.widget = { ...phone.state.widget, account, showAmounts: show };
    if (!show) phone.figures = null;
  },
  saveSummary: async ({ account, ...figures }: { account: string } & Record<string, string>) => {
    if (phone.state.widget.account !== account) {
      phone.state.widget = { ...phone.state.widget, account, showAmounts: false };
      phone.figures = null;
    }
    if (Object.keys(figures).length > 0 && phone.state.widget.showAmounts) phone.figures = figures;
  },
  clearSummary: async () => {
    phone.state.widget = { ...phone.state.widget, account: "", showAmounts: false };
    phone.figures = null;
  },
};
// Como el de Capacitor: un Proxy que también responde a `then`. Si el cliente lo devolviera tal cual, no acabaría nunca.
const proxy = new Proxy(plugin, { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => new Promise(() => undefined)) });
vi.mock("@capacitor/core", () => ({ Capacitor: { isPluginAvailable: () => available }, registerPlugin: () => proxy }));

const summary: DeviceSummary = {
  currency: "EUR",
  month: "2026-12-01",
  spentCents: 100,
  spentApproximate: false,
  balance: { kind: "money", cents: 200, approximate: false },
  at: "2026-12-27T19:05:00.000Z",
};
const server = vi.fn<() => Promise<Response>>();

let client: typeof import("./device-client");

beforeEach(async () => {
  native = true;
  available = true;
  phone.lockError = null;
  phone.figures = null;
  phone.state = {
    lang: "es",
    lock: { enabled: false, delaySeconds: 0, hasScreenLock: true },
    widget: { installed: true, showAmounts: false, account: "" },
  };
  server.mockReset().mockImplementation(async () => Response.json(summary));
  vi.stubGlobal("fetch", server);
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 15) ControlDiarioApp", maxTouchPoints: 5 });
  vi.resetModules();
  client = await import("./device-client");
});

describe("qué se enseña en Ajustes", () => {
  it("en el navegador, nada", async () => {
    native = false;
    expect(await client.detectDevice()).toBe("none");
    expect(await client.readDevice()).toBeNull();
    expect(await client.syncDevice("ana", "es")).toBe(false);
    await expect(client.releaseDevice()).resolves.toBeUndefined();
  });

  it("en una app de Android antigua, que hay que actualizarla", async () => {
    available = false;
    expect(await client.detectDevice()).toBe("update-app");
    expect(await client.readDevice()).toBeNull();
  });

  it("en la app de iPhone sin la parte nativa, nada", async () => {
    available = false;
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ControlDiarioApp", maxTouchPoints: 5 });
    expect(await client.detectDevice()).toBe("none");
  });

  it("con la parte nativa, el ajuste", async () => {
    expect(await client.detectDevice()).toBe("ready");
  });
});

describe("bloqueo", () => {
  it("se activa si la persona confirma quién es", async () => {
    expect(await client.setAppLock(true)).toBeNull();
    expect(phone.state.lock.enabled).toBe(true);
    await client.setLockDelay(300);
    expect(phone.state.lock.delaySeconds).toBe(300);
  });

  it("dice por qué no ha cambiado", async () => {
    for (const code of ["cancelled", "no-screen-lock", "failed"]) {
      phone.lockError = code;
      expect(await client.setAppLock(true)).toBe(code);
    }
    phone.lockError = "otra-cosa";
    expect(await client.setAppLock(true)).toBe("failed");
    expect(phone.state.lock.enabled).toBe(false);
  });
});

describe("widget de resumen", () => {
  it("con los importes ocultos no los pide al servidor", async () => {
    expect(await client.syncDevice("ana", "es")).toBe(false);
    expect(await client.syncDevice("ana", "es")).toBe(false);
    expect(server).not.toHaveBeenCalled();
    expect(phone.state.widget.account).toBe("ana");
    expect(phone.figures).toBeNull();
  });

  it("sin widget puesto no guarda nada, ni siquiera de qué cuenta es", async () => {
    phone.state.widget.installed = false;
    expect(await client.syncDevice("ana", "es")).toBe(false);
    expect(server).not.toHaveBeenCalled();
    expect(phone.state.widget.account).toBe("");
  });

  it("los guarda si la persona elige verlos y los borra al ocultarlos", async () => {
    await client.setWidgetAmounts("ana", true);
    expect(await client.syncDevice("ana", "es")).toBe(true);
    expect(phone.figures).toMatchObject({ spentLabel: "Gastos de diciembre", balanceLabel: "Todo tu dinero" });
    await client.setWidgetAmounts("ana", false);
    expect(phone.figures).toBeNull();
  });

  it("con otra cuenta empieza de cero", async () => {
    await client.setWidgetAmounts("ana", true);
    await client.syncDevice("ana", "es");
    expect(await client.syncDevice("berta", "es")).toBe(false);
    expect(phone.state.widget).toMatchObject({ account: "berta", showAmounts: false });
    expect(phone.figures).toBeNull();
    expect(server).toHaveBeenCalledTimes(1);
  });

  it("al cerrar sesión se vacía, aunque el resumen ya estuviera de camino", async () => {
    await client.setWidgetAmounts("ana", true);
    let answer: (response: Response) => void = () => undefined;
    server.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const sync = client.syncDevice("ana", "es");
    await vi.waitFor(() => expect(server).toHaveBeenCalled());
    await client.releaseDevice();
    answer(Response.json(summary));
    expect(await sync).toBe(false);
    expect(phone.state.widget.account).toBe("");
    expect(phone.figures).toBeNull();
  });

  it("si la sesión ya no vale, se vacía", async () => {
    await client.setWidgetAmounts("ana", true);
    server.mockImplementation(async () => new Response("{}", { status: 401 }));
    expect(await client.syncDevice("ana", "es")).toBe(false);
    expect(phone.state.widget.account).toBe("");
  });

  it("si el servidor falla, se queda con lo último", async () => {
    await client.setWidgetAmounts("ana", true);
    await client.syncDevice("ana", "es");
    const before = phone.figures;
    server.mockImplementation(async () => new Response("{}", { status: 500 }));
    expect(await client.syncDevice("ana", "es")).toBe(false);
    expect(phone.figures).toEqual(before);
  });

  it("pasa al móvil el idioma elegido en la app", async () => {
    await client.setWidgetAmounts("ana", true);
    await client.syncDevice("ana", "en");
    expect(phone.state.lang).toBe("en");
    expect(phone.figures).toMatchObject({ balanceLabel: "All your money" });
  });
});

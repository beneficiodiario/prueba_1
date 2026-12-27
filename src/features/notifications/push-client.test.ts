import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceTarget } from "./catalog";

/** El cliente de verdad con un navegador, un plugin de Android y un servidor de mentira. */

const endpointOrToken = (t: DeviceTarget) => (t.channel === "web" ? t.endpoint : t.token);
const idOf = async (value: string) => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
};

/** Dispositivos que el servidor tiene apuntados. */
const registered = new Set<string>();
const actions = vi.hoisted(() => ({ registerDeviceAction: vi.fn(), removeDeviceAction: vi.fn(), releaseDeviceAction: vi.fn(), removeOtherDevicesAction: vi.fn() }));
vi.mock("./actions", () => actions);

// ── Navegador ──
const storage = new Map<string, string>();
let subscription: string | null = null;
let subscriptions = 0;
type WorkerState = "installing" | "installed" | "activated" | "redundant";
let waiting: { state: WorkerState; addEventListener: (type: string, listener: () => void) => void; postMessage: (message: unknown) => void } | null = null;
/** Versión del service worker que estaba en marcha al suscribirse. */
let subscribedOn: "old" | "new" | null = null;
let activeWorker: "old" | "new" = "new";

const toSubscription = (endpoint: string) => ({
  toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
  unsubscribe: async () => {
    subscription = null;
    return true;
  },
});
const registration = {
  installing: null,
  get waiting() {
    return waiting;
  },
  update: async () => undefined,
  pushManager: {
    getSubscription: async () => (subscription ? toSubscription(subscription) : null),
    subscribe: async () => {
      subscribedOn = activeWorker;
      subscription = `https://fcm.googleapis.com/fcm/send/${++subscriptions}`;
      return toSubscription(subscription);
    },
  },
};

// ── App de Android ──
let native = false;
vi.mock("@/components/pwa/hooks", () => ({ isNativeShell: () => native }));
let plugin: Record<string, unknown> = {};
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android", isPluginAvailable: () => true } }));
vi.mock("@capacitor/push-notifications", () => ({
  get PushNotifications() {
    return plugin;
  },
}));

let client = await import("./push-client");
/** Entrar y salir de la cuenta cargan la página entera: solo queda lo que guarda el navegador. */
const openPage = async () => {
  vi.resetModules();
  client = await import("./push-client");
};
const options = { support: "web" as const, publicKey: "clave", account: "ana", lang: "es" as const, channelName: "Avisos" };

beforeEach(async () => {
  await openPage();
  registered.clear();
  storage.clear();
  subscription = null;
  subscribedOn = null;
  waiting = null;
  activeWorker = "new";
  native = false;
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) });
  vi.stubGlobal("navigator", { userAgent: "Chrome", serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration } });
  vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
  actions.registerDeviceAction.mockReset().mockImplementation(async (t: DeviceTarget) => {
    const id = await idOf(endpointOrToken(t));
    registered.add(id);
    return { ok: true, data: { id } };
  });
  actions.removeDeviceAction.mockReset().mockImplementation(async (id: string) => (registered.delete(id), { ok: true, data: undefined }));
  actions.releaseDeviceAction.mockReset().mockImplementation(async (t: DeviceTarget) => (registered.delete(await idOf(endpointOrToken(t))), { ok: true, data: undefined }));
  actions.removeOtherDevicesAction.mockReset().mockResolvedValue({ ok: true, data: undefined });
});

describe("el dispositivo no se queda con los avisos de otra persona", () => {
  it("activar, cerrar sesión y no dejar nada", async () => {
    const result = await client.enablePush(options);
    expect(result).toMatchObject({ ok: true });
    expect(client.readRecord()).toMatchObject({ account: "ana", id: [...registered][0] });
    await client.releasePush();
    expect(subscription).toBeNull();
    expect(registered.size).toBe(0);
    expect(client.readRecord()).toBeNull();
  });

  it("si se pierde la respuesta al activar, el navegador olvida la dirección", async () => {
    actions.registerDeviceAction.mockImplementationOnce(async (t: DeviceTarget) => {
      registered.add(await idOf(endpointOrToken(t)));
      throw new TypeError("Failed to fetch");
    });
    expect(await client.enablePush(options)).toMatchObject({ ok: false, problem: "failed" });
    expect(subscription).toBeNull();
    expect(client.readRecord()).toBeNull();
  });

  it("cerrar sesión mientras se activa: ni el servidor ni el navegador se quedan con ella", async () => {
    let reply!: () => void;
    const slow = new Promise<void>((resolve) => (reply = resolve));
    actions.registerDeviceAction.mockImplementationOnce(async (t: DeviceTarget) => {
      const id = await idOf(endpointOrToken(t));
      registered.add(id);
      await slow;
      return { ok: true, data: { id } };
    });
    const enabling = client.enablePush(options);
    await vi.waitFor(() => expect(registered.size).toBe(1));
    await client.releasePush();
    reply();
    expect(await enabling).toMatchObject({ ok: false });
    expect(subscription).toBeNull();
    expect(registered.size).toBe(0);
    expect(client.readRecord()).toBeNull();
  });

  it("cerrar sesión antes de tener la dirección: no se llega a registrar", async () => {
    let allow!: (value: string) => void;
    vi.stubGlobal("Notification", { permission: "default", requestPermission: () => new Promise((resolve) => (allow = resolve)) });
    const enabling = client.enablePush(options);
    await client.releasePush();
    allow("granted");
    expect(await enabling).toMatchObject({ ok: false });
    expect(actions.registerDeviceAction).not.toHaveBeenCalled();
    expect(subscription).toBeNull();
  });

  it("si entra otra persona, o no se sabe de quién era, se suelta", async () => {
    await client.enablePush(options);
    await client.syncPush("luis", "es");
    expect(subscription).toBeNull();
    expect(registered.size).toBe(0);

    await client.enablePush(options);
    storage.clear();
    await client.syncPush("luis", "es");
    expect(subscription).toBeNull();
    expect(registered.size).toBe(0);
  });

  it("sin conexión al entrar otra persona, el navegador la olvida igual", async () => {
    await client.enablePush(options);
    actions.releaseDeviceAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await client.syncPush("luis", "es");
    expect(subscription).toBeNull();
  });

  it("con la misma persona no toca nada, y sin avisos no llama al servidor", async () => {
    await client.syncPush("ana", "es");
    await client.enablePush(options);
    await client.syncPush("ana", "es");
    expect(subscription).not.toBeNull();
    expect(actions.registerDeviceAction).toHaveBeenCalledTimes(1);
    expect(actions.releaseDeviceAction).not.toHaveBeenCalled();
  });
});

describe("activar en la web", () => {
  it("con una versión nueva esperando, la pone en marcha antes de suscribirse", async () => {
    activeWorker = "old";
    const listeners: (() => void)[] = [];
    const worker: NonNullable<typeof waiting> = {
      state: "installed",
      addEventListener: (_, listener) => listeners.push(listener),
      postMessage: (message) => {
        expect(message).toEqual({ type: "SKIP_WAITING" });
        setTimeout(() => {
          worker.state = "activated";
          activeWorker = "new";
          waiting = null;
          for (const listener of listeners) listener();
        });
      },
    };
    waiting = worker;
    expect(await client.enablePush(options)).toMatchObject({ ok: true });
    expect(subscribedOn).toBe("new");
  });
});

describe("activados de serie", () => {
  const channels = { web: "clave", android: true };
  const { account, lang, channelName } = options;
  const offer = (who = account) => client.pushToOffer(channels, { account: who, lang, channelName });
  const permission = (value: "default" | "granted" | "denied") => vi.stubGlobal("Notification", { permission: value, requestPermission: async () => "granted" });

  beforeEach(() => {
    vi.stubGlobal("window", { PushManager: class {}, Notification: class {} });
    permission("default");
  });
  afterEach(() => void vi.useRealTimers());

  it("se proponen al entrar, y al aceptar no se vuelve a preguntar", async () => {
    expect(await offer()).toBe("web");
    expect(client.pushSettled(account)).toBe(false);
    expect(await client.enablePush(options)).toMatchObject({ ok: true });
    expect(client.pushSettled(account)).toBe(true);
    expect(await offer()).toBeNull();
  });

  it("al volver a entrar con la misma cuenta se reactivan solos", async () => {
    await client.enablePush(options);
    permission("granted");
    await client.releasePush();
    expect(registered.size).toBe(0);
    await openPage();
    expect(await offer()).toBeNull();
    expect(registered.size).toBe(1);
    expect(client.readRecord()).toMatchObject({ account });
  });

  it("mientras se cierra la sesión no se reactivan, aunque la pantalla se actualice", async () => {
    await client.enablePush(options);
    permission("granted");
    await client.releasePush();
    await client.syncPush(account, lang);
    expect(await offer()).toBeNull();
    expect(subscription).toBeNull();
    expect(registered.size).toBe(0);
  });

  it("también a quien los activó antes de que se guardara la respuesta", async () => {
    await client.enablePush(options);
    storage.delete("velora:avisos-respuesta");
    permission("granted");
    await client.syncPush(account, lang);
    await client.releasePush();
    await openPage();
    expect(await offer()).toBeNull();
    expect(registered.size).toBe(1);
  });

  it("a otra persona se le pregunta aunque el navegador ya tenga el permiso", async () => {
    await client.enablePush(options);
    permission("granted");
    await client.releasePush();
    await openPage();
    expect(await offer("luis")).toBe("web");
    expect(registered.size).toBe(0);
  });

  it("quien los apaga no los vuelve a ver, ni aunque otra persona conteste después", async () => {
    const result = await client.enablePush(options);
    if (!result.ok) throw new Error("no se activó");
    await client.disablePush(result.id, account);
    permission("granted");
    expect(await offer()).toBeNull();
    client.postponePush("luis");
    expect(await offer()).toBeNull();
    expect(registered.size).toBe(0);
  });

  it("con «Ahora no» se proponen otra vez a los 30 días", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    client.postponePush(account);
    vi.advanceTimersByTime(29 * 86_400_000);
    expect(await offer()).toBeNull();
    vi.advanceTimersByTime(2 * 86_400_000);
    expect(await offer()).toBe("web");
  });

  it("no se proponen si están bloqueados o el servidor no tiene claves", async () => {
    permission("denied");
    expect(await offer()).toBeNull();
    permission("default");
    expect(await client.pushToOffer({ web: null, android: true }, { account, lang, channelName })).toBeNull();
  });
});

describe("cerrar las demás sesiones", () => {
  it("lo intenta dos veces y dice si no ha podido", async () => {
    actions.removeOtherDevicesAction.mockResolvedValueOnce({ ok: false, error: "Hay otra operación en curso." });
    expect(await client.releaseOtherDevices()).toBe(true);
    actions.removeOtherDevicesAction.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await client.releaseOtherDevices()).toBe(false);
    expect(actions.removeOtherDevicesAction).toHaveBeenCalledTimes(4);
  });
});

describe("app de Android", () => {
  it("apagar y volver a activar no registra el token anterior, que ya no existe", async () => {
    // Como Plugin.java de Capacitor: guarda los eventos que nadie escucha y los entrega a quien llegue después.
    const listeners = new Map<string, Set<(data: unknown) => void>>();
    const retained = new Map<string, unknown[]>();
    const emit = (event: string, data: unknown) => {
      const current = listeners.get(event);
      if (!current?.size) retained.set(event, [...(retained.get(event) ?? []), data]);
      else for (const listener of [...current]) listener(data);
    };
    let token: string | null = null;
    let tokens = 0;
    plugin = {
      requestPermissions: async () => ({ receive: "granted" }),
      checkPermissions: async () => ({ receive: "granted" }),
      createChannel: async () => undefined,
      addListener: async (event: string, listener: (data: unknown) => void) => {
        const current = listeners.get(event) ?? new Set();
        listeners.set(event, current.add(listener));
        const late = retained.get(event) ?? [];
        retained.delete(event);
        for (const data of late) emit(event, data);
        return { remove: async () => void current.delete(listener) };
      },
      register: async () => {
        const fresh = token === null;
        token ??= `token-${++tokens}`;
        const value = token;
        setTimeout(() => emit("registration", { value }), 5);
        // Firebase avisa otra vez de cada token nuevo, y puede llegar cuando ya no se escucha.
        if (fresh) setTimeout(() => emit("registration", { value }), 30);
      },
      unregister: async () => void (token = null),
    };
    native = true;
    const android = { ...options, support: "android" as const };
    const first = await client.enablePush(android);
    if (!first.ok) throw new Error("no se activó");
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(retained.get("registration")).toHaveLength(1);
    await client.disablePush(first.id, "ana");
    expect(await client.enablePush(android)).toEqual({ ok: true, id: await idOf("token-2") });
    expect(token).toBe("token-2");
  });
});

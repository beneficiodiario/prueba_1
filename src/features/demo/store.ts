import type { ServerAction } from "@/components/host/host";
import type { ChartRange } from "@/features/investments/types";
import { samplePortfolio, sampleSeries, sampleWallets } from "@/features/onboarding/sample-portfolio";
import type { ISODate } from "@/lib/dates";
import { translator, type Lang } from "@/lib/i18n";
import type { ActionResult } from "@/lib/result";
import { changeFor, isLanguageAction } from "./actions";
import { DemoError, contextFor, initialState, translateState, type DemoState } from "./state";

/** La memoria de la demo: hace de servidor dentro de la página. Ni pide ni guarda nada fuera de ella. */

export interface Snapshot {
  state: DemoState;
  lang: Lang;
}

export const unavailable = (lang: Lang): string => translator(lang)("Esto no se puede hacer en la demo. En tu cuenta, sí.", "You can't do this in the demo. In your own account, you can.");

export function createDemoStore(today: ISODate, initialLang: Lang) {
  let current: Snapshot = { state: initialState(today, initialLang), lang: initialLang };
  const listeners = new Set<() => void>();
  /** Una función por acción, siempre la misma: los componentes la usan como la de verdad. */
  const bound = new Map<object, unknown>();

  const set = (next: Snapshot) => {
    current = next;
    listeners.forEach((listener) => listener());
  };

  function setLang(lang: Lang) {
    if (lang !== current.lang) set({ lang, state: translateState(current.state, today, current.lang, lang) });
  }

  function run(action: object, args: unknown[]): ActionResult<unknown> {
    if (isLanguageAction(action)) {
      const [{ lang }] = args as [{ lang: Lang }];
      setLang(lang);
      return { ok: true, data: { lang } };
    }
    const change = changeFor(action);
    if (!change) return { ok: false, error: unavailable(current.lang) };
    try {
      const [state, data] = change(current.state, contextFor(today, current.lang), args);
      set({ ...current, state });
      return { ok: true, data };
    } catch (error) {
      if (error instanceof DemoError) return { ok: false, error: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) };
      // Como en la aplicación: un fallo que no se esperaba se dice, no deja el botón mudo.
      console.error("[demo]", error);
      return { ok: false, error: translator(current.lang)("Algo ha fallado. Inténtalo de nuevo.", "Something went wrong. Please try again.") };
    }
  }

  return {
    get: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    action<Args extends unknown[], T>(action: ServerAction<Args, T>): ServerAction<Args, T> {
      const known = bound.get(action) ?? (async (...args: Args) => run(action, args));
      bound.set(action, known);
      return known as ServerAction<Args, T>;
    },
    allows: (action: object) => isLanguageAction(action) || changeFor(action) !== undefined,
    /** Lo que respondería esa dirección de `/api`. */
    async read(url: string): Promise<unknown> {
      const { pathname, searchParams } = new URL(url, "https://demo.invalid");
      const { state, lang } = current;
      if (pathname === "/api/investments/summary") return samplePortfolio(state, today, lang);
      if (pathname === "/api/investments/series") return sampleSeries(state, today, (searchParams.get("range") ?? "MAX") as ChartRange, searchParams.get("assetId") ?? undefined);
      if (pathname === "/api/wallets") return sampleWallets(state, Date.now());
      throw new Error(unavailable(lang));
    },
  };
}

export type DemoStore = ReturnType<typeof createDemoStore>;

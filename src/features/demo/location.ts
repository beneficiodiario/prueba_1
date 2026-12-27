import { INCOME_PATH } from "@/features/investments/types";
import { routes } from "@/lib/site";

/**
 * Las pantallas de la demo van detrás de la almohadilla (`/demo#/movimientos?mes=2026-05`): es una sola
 * página, el servidor no se entera y «atrás» funciona. Dentro se siguen usando las rutas de la aplicación.
 */

export interface DemoLocation {
  /** Ruta de la aplicación (`/app/movimientos`). */
  pathname: string;
  /** Sin "?". */
  search: string;
}

/** Nombre de cada pantalla y si admite abrir algo (`/app/cuentas/<id>`). */
const PATHS = {
  home: { path: routes.app, detail: false },
  transactions: { path: routes.transactions, detail: false },
  recurring: { path: routes.recurring, detail: false },
  agenda: { path: routes.agenda, detail: false },
  goals: { path: routes.goals, detail: true },
  accounts: { path: routes.accounts, detail: true },
  investments: { path: routes.investments, detail: true },
  properties: { path: routes.properties, detail: true },
  splits: { path: routes.splits, detail: false },
  wallets: { path: routes.wallets, detail: false },
} as const;

export type ScreenName = keyof typeof PATHS;

export interface Screen {
  name: ScreenName;
  id: string | null;
}

export const HOME: DemoLocation = { pathname: routes.app, search: "" };

export const splitPath = (to: string): DemoLocation => {
  const at = to.indexOf("?");
  return at < 0 ? { pathname: to, search: "" } : { pathname: to.slice(0, at), search: to.slice(at + 1) };
};

/** ¿Es una dirección de la aplicación? */
export const isAppPath = (to: string): boolean => new RegExp(`^${routes.app}(?:[/?]|$)`).test(to);

export const hashOf = (to: string): string => {
  const inside = to.slice(routes.app.length);
  return `#${inside.startsWith("/") ? inside : `/${inside}`}`;
};

/** La pantalla que pide la almohadilla. null si es otra cosa (un salto dentro de la página): se queda donde está. */
export function fromHash(hash: string): DemoLocation | null {
  if (hash === "" || hash === "#") return HOME;
  if (!hash.startsWith("#/")) return null;
  const { pathname, search } = splitPath(hash.slice(2));
  return { pathname: pathname ? `${routes.app}/${pathname}` : routes.app, search };
}

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** Qué pantalla es, o null si la demo no la tiene. */
export function screenAt(pathname: string): Screen | null {
  for (const [name, { path, detail }] of Object.entries(PATHS) as [ScreenName, (typeof PATHS)[ScreenName]][]) {
    if (pathname === path) return { name, id: null };
    if (!detail || !pathname.startsWith(`${path}/`)) continue;
    const id = decode(pathname.slice(path.length + 1));
    return id && !id.includes("/") ? { name, id } : null;
  }
  return null;
}

/** Los formularios de alta que se abren desde la dirección y que la demo no puede guardar. */
const opensForm = ({ pathname, search }: DemoLocation): boolean => {
  const params = new URLSearchParams(search);
  return [routes.investments, INCOME_PATH, routes.wallets, routes.properties].some((path) => path === pathname) && (params.has("nueva") || params.has("nuevo"));
};

export const hasScreen = (to: string): boolean => {
  const location = splitPath(to);
  return screenAt(location.pathname) !== null && !opensForm(location);
};

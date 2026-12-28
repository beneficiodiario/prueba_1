import type { Lang } from "./i18n";
import { routes } from "./site";

/** Pantallas que cuelgan de otra. */
export const IMPORT_PATH = `${routes.transactions}/importar` as const;
export const BUDGETS_PATH = `${routes.transactions}/presupuestos` as const;
export const DIVIDENDS_PATH = `${routes.investments}/cobros` as const;

/**
 * Pantallas de la aplicación que también se pueden compartir: con sesión son la pantalla de siempre y sin ella
 * enseñan un resumen público en la misma dirección, con su título y su imagen (textos en `marketing/features.ts`).
 * De esta lista salen el proxy, el sitemap y robots.txt. Las demás de `/app` llevan al acceso.
 */
export const FEATURE_PATHS = [
  routes.transactions,
  routes.scan,
  IMPORT_PATH,
  routes.phonePayments,
  routes.rules,
  BUDGETS_PATH,
  routes.accounts,
  routes.splits,
  routes.recurring,
  routes.agenda,
  routes.goals,
  routes.monthReview,
  routes.investments,
  routes.connections,
  DIVIDENDS_PATH,
  routes.wallets,
  routes.properties,
  routes.assistants,
  routes.profile,
  routes.links,
] as const;

export type FeaturePath = (typeof FEATURE_PATHS)[number];

/** Ruta interna que pinta los resúmenes. Nadie la ve: el proxy la sirve en la dirección de la pantalla. */
export const FEATURE_ROUTE = "/funciones";

export const isFeaturePath = (pathname: string): pathname is FeaturePath => (FEATURE_PATHS as readonly string[]).includes(pathname);

/** "/app/movimientos/importar" → "movimientos/importar" */
export const featureSlug = (path: string): string => path.slice(routes.app.length + 1);

export const featureRoute = (path: FeaturePath): string => `${FEATURE_ROUTE}/${featureSlug(path)}`;

/** Imagen para compartir, ya generada al compilar (`src/app/compartir`). */
export const featureImage = (path: FeaturePath, lang: Lang): string => `/compartir/${featureSlug(path).replaceAll("/", "-")}-${lang}.jpg`;

/** Lo que añaden las redes y los boletines a un enlace, y la invitación. */
const SHARING_PARAM = /^(?:ref|utm_\w+|\w*clid|igsh(?:id)?|mc_[ce]id)$/;

/**
 * ¿Es un enlace para enseñar la función? Con cualquier otro parámetro (`?nuevo=gasto`, `?editar=…`) viene de un aviso,
 * un acceso directo o un marcador de quien ya tiene cuenta, y lo que toca es entrar.
 */
export const isShareableVisit = ({ pathname, searchParams }: Pick<URL, "pathname" | "searchParams">): boolean =>
  isFeaturePath(pathname) && [...searchParams.keys()].every((name) => SHARING_PARAM.test(name));

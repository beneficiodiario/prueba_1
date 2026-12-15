/**
 * Idiomas de la aplicación: español (por defecto) e inglés.
 *
 * Los textos van juntos, en el propio sitio donde se usan: `t("Guardar", "Save")`. Así no hay
 * claves que se queden huérfanas ni textos sin traducir: TypeScript obliga a dar los dos.
 *  - componentes cliente: `const { t, locale } = useI18n()` (`@/components/i18n/provider`);
 *  - páginas y componentes de servidor: `const { t, locale } = await getI18n()` (`@/server/i18n`);
 *  - acciones, rutas y servicios: `tr("…", "…")` (`@/server/i18n`), que lee el idioma de la petición;
 *  - código compartido: recibe `lang`, `locale` o `t` como parámetro (español si falta).
 */

export const LANGS = ["es", "en"] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = "es";

/** Configuración regional de cada idioma: fechas (día/mes) e importes en euros a la europea. */
export const LOCALES: Record<Lang, string> = { es: "es-ES", en: "en-GB" };

/** Cookie con el idioma elegido en este dispositivo. Solo se guarda al elegirlo a mano. */
export const LANG_COOKIE = "velora-lang";
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Elige el texto (o cualquier valor) del idioma activo. */
export type Translate = <V>(es: V, en: V) => V;

export interface I18n {
  lang: Lang;
  locale: string;
  t: Translate;
}

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}

const make = (lang: Lang): I18n => ({ lang, locale: LOCALES[lang], t: (es, en) => (lang === "en" ? en : es) });

/** Instancias fijas: se pueden pasar por contexto o como dependencia sin provocar repintados. */
const INSTANCES: Record<Lang, I18n> = { es: make("es"), en: make("en") };

export function i18nFor(lang: Lang): I18n {
  return INSTANCES[lang];
}

export const translator = (lang: Lang): Translate => INSTANCES[lang].t;

/** "en-GB" → "en"; cualquier otra cosa → español. */
export function langFromLocale(locale: string | null | undefined): Lang {
  return /^en\b/i.test(locale ?? "") ? "en" : DEFAULT_LANG;
}

/** Lenguas de España: quien las usa en el navegador entiende mejor la versión en español. */
const SPANISH_READERS = new Set(["es", "ca", "gl", "eu"]);

/**
 * Idioma inicial según el navegador o el móvil (cabecera Accept-Language). Sin cabecera
 * (buscadores, redes sociales), español.
 */
export function langFromAcceptLanguage(header: string | null | undefined): Lang {
  if (!header) return DEFAULT_LANG;
  const preferred = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => /^\s*q=([\d.]+)\s*$/.exec(p)?.[1]).find(Boolean);
      return { base: tag.trim().split("-")[0], q: q === undefined ? 1 : Number(q) };
    })
    .filter((x) => x.base && x.base !== "*" && x.q > 0)
    .sort((a, b) => b.q - a.q)[0];
  if (!preferred) return DEFAULT_LANG;
  return SPANISH_READERS.has(preferred.base) ? "es" : "en";
}

/** Idioma a partir de unas cabeceras sueltas (proxy y better-auth, fuera del render de Next). */
export function langFromHeaders(headers: Headers | null | undefined): Lang {
  const chosen = new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([a-z]+)`).exec(headers?.get("cookie") ?? "")?.[1];
  return isLang(chosen) ? chosen : langFromAcceptLanguage(headers?.get("accept-language"));
}

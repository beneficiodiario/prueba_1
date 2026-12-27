import type { I18n } from "@/lib/i18n";
import { site } from "@/lib/site";

/** Título de la página: el de los buscadores y el que se ve en el inicio de la demo. */
export const demoTitle = (t: I18n["t"]): string => t(`Demo de ${site.name}: pruébala sin registrarte`, `${site.name} demo: try it without signing up`);

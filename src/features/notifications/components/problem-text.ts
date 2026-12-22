import type { Translate } from "@/lib/i18n";
import type { PushProblem } from "../push-client";

/** Por qué no se han podido activar los avisos y qué hacer. */
export function problemText(problem: PushProblem, support: "web" | "android", t: Translate): string {
  if (problem === "brave") {
    return t(
      "Brave los trae bloqueados. Abre brave://settings/privacy, activa «Usar los servicios de Google para la mensajería push», reinicia el navegador y vuelve a probar.",
      "Brave blocks them by default. Open brave://settings/privacy, turn on “Use Google services for push messaging”, restart the browser and try again.",
    );
  }
  if (problem === "denied") {
    return support === "android"
      ? t("Los tienes bloqueados. Actívalos en los Ajustes de Android, Aplicaciones, Velora, Notificaciones.", "They’re blocked. Turn them on in Android Settings, Apps, Velora, Notifications.")
      : t("Los tienes bloqueados para esta web. Permítelos en el icono que hay junto a la dirección, en Notificaciones, y vuelve a probar.", "They’re blocked for this site. Allow them from the icon next to the address, under Notifications, and try again.");
  }
  return t("No se han podido activar. Comprueba tu conexión y vuelve a probar.", "They couldn’t be turned on. Check your connection and try again.");
}

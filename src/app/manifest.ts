import type { MetadataRoute } from "next";
import { routes, site, siteText } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Manifiesto de la aplicación web instalable (PWA). Iconos: `npm run icons`. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { t, lang, locale } = await getI18n();
  const text = siteText(lang);
  return {
    id: "/",
    name: `${site.name} · ${text.tagline}`,
    short_name: site.name,
    description: text.description,
    lang: locale,
    dir: "ltr",
    start_url: `${routes.app}?source=pwa`,
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: site.themeColor.light,
    theme_color: site.themeColor.light,
    categories: ["finance", "productivity"],
    prefer_related_applications: false,
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/badge-96.png", sizes: "96x96", type: "image/png", purpose: "monochrome" },
    ],
    shortcuts: [
      {
        name: t("Escanear ticket", "Scan receipt"),
        short_name: t("Escanear", "Scan"),
        description: t("Haz una foto a un ticket y añade el gasto", "Take a photo of a receipt and add the expense"),
        url: routes.scan,
        icons: [{ src: "/icons/shortcut-scan-96.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: t("Añadir gasto", "Add expense"),
        short_name: t("Gasto", "Expense"),
        description: t("Apunta un gasto nuevo", "Record a new expense"),
        url: `${routes.transactions}?nuevo=gasto`,
        icons: [{ src: "/icons/shortcut-add-96.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: t("Inversiones", "Investments"),
        short_name: t("Inversiones", "Investments"),
        description: t("Mira cómo van tus inversiones", "See how your investments are doing"),
        url: routes.investments,
        icons: [{ src: "/icons/shortcut-invest-96.png", sizes: "96x96", type: "image/png" }],
      },
    ],
  };
}

import type { MetadataRoute } from "next";
import { routes, site } from "@/lib/site";

/** Manifiesto de la aplicación web instalable (PWA). Iconos: `npm run icons`. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${site.name} · ${site.tagline}`,
    short_name: site.name,
    description: site.description,
    lang: site.language,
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
        name: "Escanear ticket",
        short_name: "Escanear",
        description: "Haz una foto a un ticket y añade el gasto",
        url: routes.scan,
        icons: [{ src: "/icons/shortcut-scan-96.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Añadir gasto",
        short_name: "Gasto",
        description: "Apunta un gasto nuevo",
        url: `${routes.transactions}?nuevo=gasto`,
        icons: [{ src: "/icons/shortcut-add-96.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Inversiones",
        short_name: "Inversiones",
        description: "Mira cómo van tus inversiones",
        url: routes.investments,
        icons: [{ src: "/icons/shortcut-invest-96.png", sizes: "96x96", type: "image/png" }],
      },
    ],
  };
}

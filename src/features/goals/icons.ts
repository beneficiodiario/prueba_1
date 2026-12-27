import type { Lang } from "@/lib/i18n";

/** Iconos para elegir en un objetivo (claves de `CategoryIcon`), con lo que suelen representar. */
export const GOAL_ICONS: readonly { key: string; label: Record<Lang, string> }[] = [
  { key: "piggy-bank", label: { es: "Hucha", en: "Piggy bank" } },
  { key: "shield", label: { es: "Imprevistos", en: "Emergency fund" } },
  { key: "plane", label: { es: "Viaje", en: "Trip" } },
  { key: "home", label: { es: "Casa", en: "Home" } },
  { key: "key", label: { es: "Llaves", en: "Keys" } },
  { key: "car", label: { es: "Coche", en: "Car" } },
  { key: "bike", label: { es: "Bici", en: "Bike" } },
  { key: "laptop", label: { es: "Portátil", en: "Laptop" } },
  { key: "smartphone", label: { es: "Móvil", en: "Phone" } },
  { key: "graduation-cap", label: { es: "Estudios", en: "Studies" } },
  { key: "baby", label: { es: "Bebé", en: "Baby" } },
  { key: "heart-pulse", label: { es: "Salud", en: "Health" } },
  { key: "paw-print", label: { es: "Mascota", en: "Pet" } },
  { key: "gift", label: { es: "Regalo", en: "Gift" } },
  { key: "ticket", label: { es: "Evento", en: "Event" } },
  { key: "music", label: { es: "Música", en: "Music" } },
  { key: "wrench", label: { es: "Reforma", en: "Repairs" } },
  { key: "trending-up", label: { es: "Inversión", en: "Investment" } },
];

export const DEFAULT_GOAL_ICON = "piggy-bank";

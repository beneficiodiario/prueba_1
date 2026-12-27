import type { Lang } from "@/lib/i18n";

/**
 * Comunidades y ciudades autónomas con su serie del Índice de Precios de Vivienda del INE (IPV,
 * vivienda general, base 2025). Códigos comprobados en `DATOS_TABLA/79563` el 27 dic 2026.
 *
 * Al cambiar de base, el INE crea series nuevas y deja de actualizar las anteriores: si el último
 * trimestre se queda parado, hay que volver a sacar los códigos de `TABLAS_OPERACION/IPV`.
 */
export const REGIONS = [
  { id: "AN", label: { es: "Andalucía", en: "Andalusia" }, series: "IPV1623" },
  { id: "AR", label: { es: "Aragón", en: "Aragon" }, series: "IPV1638" },
  { id: "AS", label: { es: "Asturias", en: "Asturias" }, series: "IPV1653" },
  { id: "IB", label: { es: "Illes Balears", en: "Balearic Islands" }, series: "IPV1668" },
  { id: "CN", label: { es: "Canarias", en: "Canary Islands" }, series: "IPV1534" },
  { id: "CB", label: { es: "Cantabria", en: "Cantabria" }, series: "IPV1549" },
  { id: "CL", label: { es: "Castilla y León", en: "Castile and León" }, series: "IPV1564" },
  { id: "CM", label: { es: "Castilla-La Mancha", en: "Castilla-La Mancha" }, series: "IPV1579" },
  { id: "CT", label: { es: "Cataluña", en: "Catalonia" }, series: "IPV1594" },
  { id: "CE", label: { es: "Ceuta", en: "Ceuta" }, series: "IPV1512" },
  { id: "VC", label: { es: "Comunitat Valenciana", en: "Valencian Community" }, series: "IPV1392" },
  { id: "EX", label: { es: "Extremadura", en: "Extremadura" }, series: "IPV1407" },
  { id: "GA", label: { es: "Galicia", en: "Galicia" }, series: "IPV1422" },
  { id: "RI", label: { es: "La Rioja", en: "La Rioja" }, series: "IPV1497" },
  { id: "MD", label: { es: "Comunidad de Madrid", en: "Community of Madrid" }, series: "IPV1437" },
  { id: "ML", label: { es: "Melilla", en: "Melilla" }, series: "IPV1517" },
  { id: "MC", label: { es: "Región de Murcia", en: "Region of Murcia" }, series: "IPV1452" },
  { id: "NC", label: { es: "Navarra", en: "Navarre" }, series: "IPV1467" },
  { id: "PV", label: { es: "País Vasco", en: "Basque Country" }, series: "IPV1482" },
] as const satisfies readonly { id: string; label: Record<Lang, string>; series: string }[];

export type RegionId = (typeof REGIONS)[number]["id"];

export function findRegion(id: string | null) {
  return REGIONS.find((r) => r.id === id) ?? null;
}

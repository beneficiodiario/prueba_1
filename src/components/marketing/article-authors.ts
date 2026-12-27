import type { Lang } from "@/lib/i18n";

/** Quién firma las páginas informativas: solo el nombre y el papel. */
export const articleAuthors: readonly { name: string; role: Record<Lang, string> }[] = [
  { name: "Sergio Olmo", role: { es: "Cofundador de BeneficioDiario", en: "Co-founder of BeneficioDiario" } },
  { name: "Javier Rodríguez", role: { es: "Cofundador de BeneficioDiario", en: "Co-founder of BeneficioDiario" } },
];

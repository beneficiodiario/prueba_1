import { routes } from "@/lib/site";

/** Enlaces a las calculadoras para el pie. Igual que `guide-links.ts`: sin arrastrar los textos al navegador. */
export const calculatorLinks = [
  { href: routes.calculators.index, label: { es: "Todas las calculadoras", en: "All calculators" } },
  { href: routes.calculators.mortgage, label: { es: "Hipoteca", en: "Mortgage" } },
  { href: routes.calculators.form721, label: { es: "Modelo 721", en: "Form 721" } },
  { href: routes.calculators.fifo, label: { es: "Ganancias por FIFO", en: "FIFO gains" } },
] as const;

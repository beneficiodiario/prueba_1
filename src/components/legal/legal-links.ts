import { routes } from "@/lib/site";

/** Documentos legales, en el orden en que se enseñan (pie y final de cada documento). */
export const legalLinks = [
  { href: routes.legal.notice, label: { es: "Aviso legal", en: "Legal notice" } },
  { href: routes.legal.privacy, label: { es: "Política de privacidad", en: "Privacy policy" } },
  { href: routes.legal.cookies, label: { es: "Política de cookies", en: "Cookie policy" } },
  { href: routes.legal.terms, label: { es: "Términos y condiciones", en: "Terms and conditions" } },
] as const;

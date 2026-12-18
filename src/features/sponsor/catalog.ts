/**
 * Pantalla de patrocinador: el anuncio que se ve al abrir la app, como mucho uno por hora.
 *
 * Para cambiar lo que se anuncia basta con editar `SPONSORS`:
 * - con varios, se turnan (uno distinto cada hora); con la lista vacía no se muestra nada;
 * - `image`: 1200 × 630, siempre en /public/sponsors. No uses una imagen del servidor del anunciante:
 *   recibiría la IP de quien usa la app, y la política de privacidad dice que no recibe nada;
 * - `notice`: la advertencia de riesgo, obligatoria si se anuncian inversiones o criptoactivos.
 * El anuncio no se elige con datos de la persona y no carga código de nadie. Hay usuarios desde los
 * 14 años: nada de apuestas, alcohol ni productos solo para adultos.
 */

import type { Lang } from "@/lib/i18n";

/**
 * Primer día con anuncios (en Madrid). Hasta entonces cada persona ve una sola vez el aviso: los Términos
 * prometen avisar con antelación de los cambios relevantes. La fecha sale también en los textos legales.
 */
export const SPONSOR_START_DATE = "2027-01-01";
export const SPONSOR_START = Date.parse(`${SPONSOR_START_DATE}T00:00:00+01:00`);

export interface SponsorTexts {
  title: string;
  text: string;
  /** Texto del botón. */
  cta: string;
  notice?: string;
}

export interface Sponsor {
  id: string;
  /** Quién se anuncia: se enseña siempre junto a «Publicidad». */
  advertiser: string;
  url: string;
  image: string;
  texts: Record<Lang, SponsorTexts>;
}

/** Lo que toca enseñar: el aviso previo o un anuncio. */
export type SponsorTurn = { kind: "notice" } | { kind: "ad"; sponsor: Sponsor };

export const SPONSORS: readonly Sponsor[] = [
  {
    id: "beneficiodiario",
    advertiser: "BeneficioDiario",
    url: "https://beneficiodiario.com/",
    image: "/sponsors/beneficiodiario.webp",
    texts: {
      es: {
        title: "Las guías de BeneficioDiario",
        text: "Wallets, airdrops e impuestos cripto en España, explicados con fuentes y con los riesgos claros. Las hace el mismo equipo que Velora y son gratis.",
        cta: "Ver las guías",
      },
      en: {
        title: "Guides from BeneficioDiario",
        text: "Wallets, airdrops and crypto taxes in Spain, explained with sources and with the risks made clear. Written by the team behind Velora, and free to read.",
        cta: "See the guides",
      },
    },
  },
];

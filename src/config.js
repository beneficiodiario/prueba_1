// ════════════════════════════════════════════════════════════════
//  CONFIGURACIÓN DE ANALÍTICA Y MONETIZACIÓN — BeneficioDiario
//  Este es el ÚNICO archivo que necesitas editar.
//  Cambia solo los valores entre comillas; no toques los nombres.
// ════════════════════════════════════════════════════════════════

import { SITE } from './data/seo.js'

// ── 1) ANALÍTICA ───────────────────────────────────────────────
// Vercel Web Analytics se integra en ConsentProvider. Actívalo en el panel
// del proyecto Vercel; solo se carga al aceptar la categoría de analítica.
//
// Google Analytics 4 (opcional, se suma a Vercel). Pega aquí el ID
// "G-XXXXXXXXXX" que te da GA → Admin → Flujos de datos. Si lo dejas
// vacío, GA no se carga. Vercel Analytics sigue funcionando igual.
export const GA4_MEASUREMENT_ID = 'G-DBEE0W706C'

// ── 2) ANUNCIOS (Google AdSense) ────────────────────────────────
// Los números de "slot" salen de AdSense → Anuncios → Por bloque de anuncios.
//   client = tu ID de editor (ca-pub-XXXX). slots = el número de cada bloque.
// Sin anuncio no se pinta nada: Google no aprueba webs con huecos vacíos ni
// «tu anuncio aquí». Los formatos de ancla y de pantalla completa se gestionan
// en AdSense (anuncios automáticos), no con barras propias.
export const ADS_ENABLED = true // pon false para ocultar TODOS los anuncios

export const ADSENSE = {
  client: 'ca-pub-9078026717479448', // ID de editor de AdSense
  slots: {
    banner:    '7937940897', // Display · artículos, bajo la imagen
    inArticle: '3998695888', // In-article · dentro del cuerpo de los posts
  },
}

// A-ADS (red cripto) — respaldo TEMPORAL mientras AdSense no esté activo.
// En cuanto rellenes los 'slots' de AdSense arriba, AdSense tiene prioridad
// y A-ADS deja de mostrarse. Déjalo vacío ('') si no quieres respaldo.
export const A_ADS = {
  banner: '2438815',
  inArticle: '',
}

// ── 3) NEWSLETTER (Beehiiv) ─────────────────────────────────────
// ID del formulario de Beehiiv (Grow → Subscribe Forms → Embed). Es el valor
// que aparece en data-beehiiv-form="..." dentro del código que te da Beehiiv.
// Mientras esté vacío verás un cajón de ejemplo.
export const BEEHIIV_FORM_ID = '5729e3fe-2866-4dc3-9cb7-10c7694b174d'

// ── 4) COMUNIDAD EXTERNA (sección "Novedades") ─────────────────
// Dejar todos los campos vacíos oculta los botones de redes bajo la noticia.
// (Antes se usaba para la comunidad de Abstract, retirada de la web.)
export const ABSTRACT_COMMUNITY = {}

// ── 5) APP VELORA (página /velora) ─────────────────────────────────
// Pega aquí los tres enlaces. El que esté vacío se muestra como
// "Próximamente" y no se puede pulsar.
export const APP_LINKS = {
  web:     SITE.appUrl, // PWA, se abre en el navegador
  android: '', // Google Play o descarga directa de la APK
  ios:     '', // App Store o TestFlight
}

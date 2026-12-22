import "server-only";

/**
 * Precios con el IVA incluido, en céntimos de euro. Solo servidor: mientras los planes no se vendan
 * se enseñan difuminados, y un precio en el código del navegador se podría leer.
 */
export const INVESTOR_YEAR_CENTS = 499;
/** Informe de la renta de un ejercicio. */
export const TAX_REPORT_CENTS = 499;
/** Proteger un mes el link de «Links de interés» con Investor (sin plan, `PROTECTION_CENTS`). */
export const INVESTOR_PROTECTION_CENTS = 200;

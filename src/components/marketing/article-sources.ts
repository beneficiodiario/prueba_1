/** Día en que se consultaron las fuentes de los bancos, las comparativas y los modelos 720 y 721. */
export const ARTICLES_CONSULTED = "2026-12-27";

const TAX_AGENCY = "https://sede.agenciatributaria.gob.es";
const FORMS = `${TAX_AGENCY}/Sede/todas-gestiones/impuestos-tasas/declaraciones-informativas`;
const FORM_720 = `${FORMS}/modelo-720-decla_____sobre-bienes-derechos-extranjero_`;
const FORM_721 = `${FORMS}/modelo-721-decla-sobre-monedas-extranjero`;
const BOE = "https://www.boe.es/buscar";

/** Fuentes de esas páginas. Son las mismas en los dos idiomas, salvo las que también existen en inglés (`…En`). */
export const articleUrls = {
  // Ayuda pública de cada entidad.
  bbva: "https://www.bbva.es/finanzas-vistazo/ef/cuentas/extracto-bancario.html",
  santander: "https://www.bancosantander.es/faqs/particulares/operativa-banca-digital/como-consultar-descargar-movimientos-cuenta/",
  caixabankAccounts: "https://www.caixabank.es/particular/atencioclient/faqs/accesolo_faq7_es.html",
  caixabankStatement: "https://www.caixabank.es/particular/cuentas-bancarias/extracto-bancario-p.html",
  caixabankFiles: "https://www.caixabank.es/empresa/transferenciaficheros/recepcionficheros_es.html",
  imagin: "https://www.imagin.com/contacto",
  ing: "https://www.ing.es/preguntas-frecuentes/movimientos",
  unicajaMovements: "https://www.unicajabanco.es/es/guia-operaciones-banca-digital/mis-cuentas/movimientos",
  unicajaPrint: "https://www.unicajabanco.es/es/guia-operaciones-banca-digital/mis-cuentas/como-imprimir-el-listado-de-movimientos-de-mi-cuenta",
  abancaStatement: "https://www.abanca.com/es/ayuda/como-solicitar-el-extracto-de-movimientos-de-mi-cuenta/",
  abancaAccounts: "https://www.abanca.com/es/ayuda/productos/cuentas/",
  ibercaja: "https://www.ibercaja.es/empresas/banca-digital-empresas/servicios/gestion-correos-web/",
  n26: "https://support.n26.com/es-es/pagos-transferencias-y-retiradas/saldo-y-limites/como-descargar-extracto-bancario-n26",
  n26En: "https://support.n26.com/en-eu/account-and-personal-details/bank-statements-and-confirmations/how-to-get-bank-statement-n26",
  revolut: "https://help.revolut.com/es-ES/help/profile-and-plan/managing-my-account/account-statement-per-chosen-currency/",
  revolutEn: "https://help.revolut.com/en-IE/help/profile-and-plan/managing-my-account/account-statement-per-chosen-currency/",
  wise: "https://wise.com/es/help/articles/2736049/como-descargo-un-extracto",
  wiseEn: "https://wise.com/help/articles/2736049/how-do-i-download-a-statement",
  // Acceso a las cuentas por terceros.
  accountInformation: "https://clientebancario.bde.es/pcb/es/blog/informacion_cuentas_iniciacion_pagos.html",
  paymentServices: `${BOE}/act.php?id=BOE-A-2018-16036`,
  accessRenewal: `${BOE}/doc.php?id=DOUE-L-2022-81784`,
  // Modelos 720 y 721.
  taxLaw: `${BOE}/act.php?id=BOE-A-2003-23186`,
  taxRules: `${BOE}/act.php?id=BOE-A-2007-15984`,
  law5of2022: `${BOE}/act.php?id=BOE-A-2022-3712`,
  incomeTax: `${BOE}/act.php?id=BOE-A-2006-20764`,
  courtRuling: "https://curia.europa.eu/jcms/upload/docs/application/pdf/2022-01/cp220018es.pdf",
  form720: `${TAX_AGENCY}/Sede/procedimientoini/GI34.shtml`,
  form720Deadline: `${FORM_720}/plazos-presentacion.html`,
  form720Faq: `${FORM_720}/preguntas-frecuentes.html`,
  form720Penalties: `${FORM_720}/preguntas-frecuentes/sanciones-efectos.html`,
  form720Order: `${BOE}/act.php?id=BOE-A-2013-954`,
  form721: `${TAX_AGENCY}/Sede/procedimientoini/GI55.shtml`,
  form721Deadline: `${FORM_721}/plazos-presentacion.html`,
  form721Faq: `${FORM_721}/preguntas-frecuentes-sobre-modelo-721.html`,
  form721Order: `${BOE}/doc.php?id=BOE-A-2023-17429`,
  informativeNews: `${TAX_AGENCY}/static_files/Sede/Tema/Declaraciones_informativas/2026/NOVEDADES_2026.pdf`,
} as const;

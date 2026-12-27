/** Día en que se consultaron las fuentes oficiales y se revisaron las calculadoras. */
export const CONSULTED = "2026-12-27";

const FORM_721 = "https://sede.agenciatributaria.gob.es/Sede/todas-gestiones/impuestos-tasas/declaraciones-informativas/modelo-721-decla-sobre-monedas-extranjero";
const TAX_MANUALS = "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos";
const BANK_OF_SPAIN = "https://clientebancario.bde.es/pcb/es/menu-horizontal";

/** Fuentes oficiales de las calculadoras, iguales en los dos idiomas. */
export const sourceUrls = {
  mortgageLaw: "https://www.boe.es/buscar/act.php?id=BOE-A-2019-3814",
  mortgageFees: `${BANK_OF_SPAIN}/podemosayudarte/comisiones/comisionesproductosbancarios/compensacion-o-comision-por-reembolso-o-amortizacion-anticipada-total-o-parcial.html`,
  mortgageFeesBefore: `${BANK_OF_SPAIN}/productosservici/financiacion/hipotecas/guia-textual/vidahipoteca/Cancelacion_anticipada.html`,
  form721Rules: "https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984",
  form721Order: "https://www.boe.es/buscar/doc.php?id=BOE-A-2023-17429",
  form721Faq: `${FORM_721}/preguntas-frecuentes-sobre-modelo-721.html`,
  form721Deadline: `${FORM_721}/preguntas-frecuentes-sobre-modelo-721/plazo-presentacion-modelo-721.html`,
  incomeTax: "https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764",
  cryptoManual: `${TAX_MANUALS}/manuales-practicos/irpf-2025/c11-ganancias-perdidas-patrimoniales/monedas-virtuales/compra-venta-monedas-virtuales-tributacion-inversor.html`,
  lossesManual: `${TAX_MANUALS}/manuales-practicos/irpf-2025/c11-ganancias-perdidas-patrimoniales/ganancias-perdidas-patrimoniales-que-no-bi/perdidas-patrimoniales-que-no-se-tales.html`,
  deferredLosses: `${TAX_MANUALS}/manuales-ayuda-presentacion/irpf-2025/7-cumplimentacion-irpf/7_6-ganancias-perdidas-patrimoniales/7_6_1-conceptos-generales/7_6_1_1-concepto-ganancias-perdidas-patrimoniales/integracion-diferida-perdidas-patrimoniales.html`,
} as const;

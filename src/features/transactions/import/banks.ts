import type { ColumnMap, ColumnRole } from "./detect";
import { titleText } from "./values";

/**
 * Entidades que se reconocen por los títulos de su extracto. Solo entran cabeceras vistas en al menos
 * dos sitios independientes y que nadie más usa; la fuente va encima de cada una. Las que tienen unos
 * títulos corrientes se leen igual de bien con la detección general, sin decir de quién son: están
 * comprobadas en `banks.test.ts`. Módulo puro.
 */

interface BankFormat {
  bank: string;
  /** Títulos en su orden. Los que acaban en "?" no salen en todas las descargas. */
  header: readonly string[];
  /** Nombre de la hoja, si los títulos no bastan para distinguirla. */
  sheet?: string;
  columns: Partial<Record<ColumnRole, string>>;
}

const FORMATS: readonly BankFormat[] = [
  {
    // https://github.com/sla1k/smoothment/blob/26236224e8/src/smoothment/statement/parsers/bbva.py
    // https://github.com/Mesteriis/bb-marketplace/blob/98baffd820/plugins/ledger/src/adapters/bb/accounts/bbva-xlsx.ts
    // https://github.com/egofer/bbva-es-excel-to-qif/blob/e2df88c5bd/README.md
    bank: "BBVA",
    // "Observaciones" puede traer el número de la tarjeta: no se guarda.
    header: ["F.Valor", "Fecha", "Concepto", "Movimiento", "Importe", "Divisa", "Disponible", "Divisa", "Observaciones"],
    columns: { date: "Fecha", concept: "Concepto", note: "Movimiento", amount: "Importe", currency: "Divisa", balance: "Disponible" },
  },
  {
    // https://github.com/antoniovelazquezbarroso/AV_RStudio/blob/17b8909500/LOAD_BS.R
    // https://github.com/sla1k/smoothment/blob/26236224e8/src/smoothment/statement/parsers/santander.py
    // https://github.com/w0rmr1d3r/finance-tracker/blob/d122752bb0/README.md
    bank: "Santander",
    header: ["FECHA OPERACIÓN", "FECHA VALOR", "CONCEPTO", "IMPORTE EUR", "SALDO"],
    columns: { date: "FECHA OPERACIÓN", concept: "CONCEPTO", amount: "IMPORTE EUR", balance: "SALDO" },
  },
  {
    // https://github.com/scavero/moooney/blob/d1ac6974ae/docs/DESIGN.md
    // https://github.com/Mesteriis/bb-marketplace/blob/411f0b6967/plugins/ledger/src/adapters/bb/accounts/santander-xlsx.ts
    // https://github.com/jecoque12/app-finanzas/blob/8120b4de6f/CLAUDE.md
    bank: "Santander",
    header: ["Fecha operación", "Fecha valor", "Concepto", "Importe", "Saldo", "Divisa"],
    sheet: "Movimientos de tu cuenta",
    columns: { date: "Fecha operación", concept: "Concepto", amount: "Importe", balance: "Saldo", currency: "Divisa" },
  },
  {
    // https://github.com/hansv/auto-sheet/blob/29f862ed99/test-files/bank-2.csv
    // https://github.com/gutisg/despeses/blob/87594f0bc4/backend/app/parsers/caixabank_xls.py
    // https://github.com/JoseGlezHerrera/cuadre/blob/ed1aa16f96/app/src/core/import/caixabank.ts
    bank: "CaixaBank",
    header: ["Fecha", "Fecha valor", "Movimiento", "Más datos", "Importe", "Saldo"],
    columns: { date: "Fecha", concept: "Movimiento", note: "Más datos", amount: "Importe", balance: "Saldo" },
  },
  {
    // https://github.com/juanmaaf/Fullscope/blob/552df149c9/backend/tests/fake_caixabank.py
    // https://github.com/fmkiko/python_dev_AI_IBM/blob/e707ad07e0/app/analizar_ficheros/ficheros/csv/TT221124.139_2021.csv
    bank: "CaixaBank",
    header: [
      ...["Número de cuenta", "Oficina", "Divisa", "F. Operación", "F. Valor", "Ingreso (+)", "Gasto (-)", "Saldo (+)", "Saldo (-)", "Concepto común", "Concepto propio", "Referencia 1", "Referencia 2"],
      ...Array.from({ length: 10 }, (_, i) => `Concepto complementario ${i + 1}`),
    ],
    // Los conceptos común y propio son códigos: el texto está en los complementarios.
    columns: { date: "F. Operación", concept: "Concepto complementario 1", note: "Concepto complementario 2", debit: "Gasto (-)", credit: "Ingreso (+)", balance: "Saldo (+)", currency: "Divisa" },
  },
  {
    // https://github.com/sirwilliamdev/actual-importer-imagin/blob/52f4a79c1d/README.md
    // https://github.com/ribes14/financetracker-app/blob/17c95bfa01/src/backend/ft/readers/imagin.py
    // https://github.com/dasuarezang/kreix/blob/1077c62888/etl/imagin_parser.py
    bank: "imagin",
    header: ["Concepto", "Fecha", "Importe", "Saldo"],
    columns: { date: "Fecha", concept: "Concepto", amount: "Importe", balance: "Saldo" },
  },
  {
    // https://github.com/hansv/auto-sheet/blob/29f862ed99/test-files/bank-1.csv
    // https://github.com/alejandroo313/beancoutn-financial-aggregator/blob/9c85794cf2/parsers/bank_profiles.py
    // https://github.com/Gummiees/wealthfolio-importer/blob/2fb2392c5e/tests/test_importers.py
    bank: "Sabadell",
    header: ["F. Operativa", "Concepto", "F. Valor", "Importe", "Saldo", "Referencia 1", "Referencia 2"],
    columns: { date: "F. Operativa", concept: "Concepto", amount: "Importe", balance: "Saldo" },
  },
  {
    // https://github.com/WarcryMaster/SauronSheet/blob/519b6f216e/openspec/specs/excel-statement-parser/spec.md
    // https://github.com/egofer/ing-es-excel-to-qif/blob/880320a1ed/ing2qif.py (con IMAGEN en 6d6bd1cce7)
    // https://github.com/antoniovelazquezbarroso/AV_RStudio/blob/17b8909500/LOAD_ING.R (sin SALDO)
    bank: "ING",
    header: ["F. VALOR", "CATEGORÍA", "SUBCATEGORÍA", "DESCRIPCIÓN", "COMENTARIO", "IMAGEN?", "IMPORTE (€)", "SALDO (€)?"],
    columns: { date: "F. VALOR", concept: "DESCRIPCIÓN", note: "COMENTARIO", category: "CATEGORÍA", amount: "IMPORTE (€)", balance: "SALDO (€)" },
  },
  {
    // Antes de esta tabla puede ir la de los pendientes, con otros títulos: aún no se han cargado.
    // https://github.com/plazoleta-dev/OpenFinance/blob/6e32ddb163/docs/product/bancos.md
    // https://github.com/KashaMalaga/KashaFlow/blob/a4058e7a06/tests/bankinter-import.test.ts
    // https://github.com/ErmoGarcia/expense_toolkit/blob/1d0eb8cb32/examples/bankinter.xlsx
    bank: "Bankinter",
    header: ["Fecha contable", "Fecha valor", "Descripción", "Importe", "Saldo", "Divisa"],
    columns: { date: "Fecha contable", concept: "Descripción", amount: "Importe", balance: "Saldo", currency: "Divisa" },
  },
  {
    // https://github.com/pablonete/peris/blob/1cec445c2d/model/cashflow/import.test.ts
    // https://github.com/Alneb/atlas/blob/f989e6c340/plugins/beta/finance/importers/unicaja-account.toml
    bank: "Unicaja",
    header: ["Fecha de operación", "Fecha valor", "Concepto", "Importe", "Divisa", "Saldo", "Divisa", "Nº mov", "Oficina?", "Categoría?", "Código Devolución?", "Concepto Devolución?"],
    columns: { date: "Fecha de operación", concept: "Concepto", category: "Categoría", amount: "Importe", balance: "Saldo", currency: "Divisa" },
  },
  {
    // https://github.com/macarracedo/app-finanzas/blob/8b0acad368/src/features/bank/import/import.test.ts
    // https://github.com/informaticadoslago/condominios/blob/d2979b4cfb/app/Services/MovimientosBancarios/ImportarMovimientosBancariosCsv.php
    bank: "Abanca",
    header: ["F. VALOR", "F. CONTABLE", "F. OPERACIÓN", "TIPO OPERACIÓN", "DESCRIPCIÓN", "REFERENCIA", "IMPORTE", "SALDO", "DIVISA"],
    columns: { date: "F. OPERACIÓN", concept: "DESCRIPCIÓN", note: "TIPO OPERACIÓN", amount: "IMPORTE", balance: "SALDO", currency: "DIVISA" },
  },
  ...["Fecha Oper", "Fecha Operacion"].map((date) => ({
    // https://github.com/adrianJG11/MyVault/blob/4e3cb59124/backend/transactions/ibercaja_importer.py
    // https://github.com/idevthings/fincontrol/blob/1200137c51/src/app/services/file-processing.service.spec.ts
    // https://github.com/jecoque12/app-finanzas/blob/8120b4de6f/CLAUDE.md
    // https://github.com/jadueno/rumbo/blob/39d8da4f2f/src/domain/statementImport.test.ts
    bank: "Ibercaja",
    header: ["Nº Orden", date, "Fecha Valor", "Concepto", "Descripción", "Referencia", "Importe", "Saldo"],
    // El concepto es el tipo de operación ("TARJETA VISA"): el comercio está en la descripción.
    columns: { date, concept: "Descripción", note: "Concepto", amount: "Importe", balance: "Saldo" },
  })),
  {
    // https://github.com/siddhantgoel/beancount-n26/blob/c20d9da7fc/beancount_n26/__init__.py
    // https://github.com/c-vigo/beancount-importers/blob/02c986e626/beancount_importers/importers/n26.py
    bank: "N26",
    header: ["Booking Date", "Value Date", "Partner Name", "Partner Iban", "Type", "Payment Reference", "Account Name", "Amount (EUR)", "Original Amount", "Original Currency", "Exchange Rate"],
    columns: { date: "Booking Date", concept: "Partner Name", note: "Payment Reference", amount: "Amount (EUR)" },
  },
  {
    // https://github.com/plazoleta-dev/OpenFinance/blob/6e32ddb163/docs/product/bancos.md
    // https://github.com/Gummiees/wealthfolio-importer/blob/b4605aa535/wealthfolio_importer/parsers/revolut_current.py
    // https://github.com/devindepe/bluecoins-bank-converter/blob/6261b26369/converters/revolut.py
    bank: "Revolut",
    header: ["Tipo", "Producto", "Fecha de inicio", "Fecha de finalización", "Descripción", "Importe", "Comisión", "Divisa", "State", "Saldo"],
    // Cada producto (cuenta, huchas…) lleva su propio saldo: se importan como cuentas distintas.
    columns: { date: "Fecha de finalización", concept: "Descripción", amount: "Importe", currency: "Divisa", status: "State", balance: "Saldo", account: "Producto" },
  },
  {
    // https://github.com/w0rmr1d3r/finance-tracker/blob/d122752bb0/README.md
    // https://github.com/plazoleta-dev/OpenFinance/blob/6e32ddb163/docs/product/bancos.md
    bank: "Revolut",
    header: ["Type", "Product", "Started Date", "Completed Date", "Description", "Amount", "Fee", "Currency", "State", "Balance"],
    columns: { date: "Completed Date", concept: "Description", amount: "Amount", currency: "Currency", status: "State", balance: "Balance", account: "Product" },
  },
  {
    // https://github.com/Xm798/bean-sieve/blob/c224d7eb22/examples/wise/Wise_EUR_20300301-20300331.csv
    // https://github.com/urbudget/urbudget/blob/edd97d397b/shared/fixtures/bank-files/gb-wise-statement.csv
    bank: "Wise",
    header: [
      ...["TransferWise ID", "Date", "Date Time", "Amount", "Currency", "Description", "Payment Reference", "Running Balance", "Exchange From", "Exchange To", "Exchange Rate", "Payer Name", "Payee Name"],
      ...["Payee Account Number", "Merchant", "Card Last Four Digits", "Card Holder Full Name", "Attachment", "Note", "Total fees", "Exchange To Amount", "Transaction Type", "Transaction Details Type"],
    ],
    columns: { date: "Date", concept: "Description", note: "Payment Reference", amount: "Amount", currency: "Currency", balance: "Running Balance" },
  },
];

export interface RecognisedBank {
  name: string;
  /** Títulos de cada descarga que se reconoce, en su orden y sin los que no salen siempre. */
  headers: readonly (readonly string[])[];
}

/** Entidades que se reconocen, con sus títulos. De aquí salen las páginas públicas de bancos: así no se desincronizan. */
export const RECOGNISED_BANKS: readonly RecognisedBank[] = [...new Set(FORMATS.map((format) => format.bank))].map((name) => ({
  name,
  headers: FORMATS.filter((format) => format.bank === name).map((format) => format.header.filter((title) => !title.endsWith("?"))),
}));

/** Dónde está cada título de un formato en esa fila, si son justo esos y en ese orden. Las celdas vacías no cuentan. */
function positionsOf({ header }: BankFormat, titles: readonly { text: string; index: number }[]): Map<string, number> | null {
  const found = new Map<string, number>();
  let at = 0;
  for (const name of header) {
    const text = titleText(name);
    if (titles[at]?.text === text) {
      if (!found.has(text)) found.set(text, titles[at].index);
      at += 1;
    } else if (!name.endsWith("?")) return null;
  }
  return at === titles.length ? found : null;
}

export function bankFormatOf(cells: readonly string[], sheet: string | null): { bank: string; columns: ColumnMap } | null {
  const titles = cells.flatMap((cell, index) => (titleText(cell) ? [{ text: titleText(cell), index }] : []));
  if (titles.length < 4) return null;
  for (const format of FORMATS) {
    if (format.sheet && titleText(format.sheet) !== titleText(sheet ?? "")) continue;
    const positions = positionsOf(format, titles);
    if (!positions) continue;
    const columns = Object.entries(format.columns).flatMap(([role, name]) => {
      const index = positions.get(titleText(name));
      return index === undefined ? [] : [[role, index] as const];
    });
    return { bank: format.bank, columns: Object.fromEntries(columns) };
  }
  return null;
}

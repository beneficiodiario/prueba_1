import { expect, test, type Page } from "@playwright/test";
import { utils, write } from "@e965/xlsx";
import { makePdf, rightAligned, type PdfText } from "../src/features/transactions/import/fixtures/pdf";

// Todos los extractos son inventados. Con el usuario principal: nombres e importes únicos en cada ejecución.
const TODAY = new Date();
const day = (daysAgo: number) => {
  const d = new Date(TODAY.getTime() - daysAgo * 86_400_000);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

const iso = (daysAgo: number) => day(daysAgo).split("/").reverse().join("-");

async function createAccount(page: Page, name: string, balance: string) {
  await page.goto("/app/cuentas");
  await page.getByRole("button", { name: /^(Crear la primera|Nueva)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel("Saldo actual").fill(balance);
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();
}

/** Importe distinto en cada llamada y ejecución: uno ya guardado ese día saldría como repetido. */
let lastCents = Date.now() % 9_000_000;
const amount = () => {
  lastCents += 101;
  return `${10 + Math.floor(lastCents / 100)},${String(lastCents % 100).padStart(2, "0")}`;
};

/** "1234,56" como lo pinta la app: "1.234,56 €", con el punto opcional. */
const money = (value: string) => new RegExp(`^${value.replace(/\B(?=(\d{3})+,)/g, "\\.?")}\\s€$`);

async function chooseFile(page: Page, content: string | Uint8Array, name: string, mimeType = "") {
  const input = page.getByLabel("Archivo del banco");
  await expect(async () => {
    await input.setInputFiles({ name, mimeType, buffer: Buffer.from(content) });
    // La página vacía el campo al leerlo: si sigue lleno, aún no estaba lista.
    expect(await input.evaluateAll((inputs) => inputs.every((i) => !(i as HTMLInputElement).value))).toBe(true);
  }).toPass();
}

const chooseCsv = (page: Page, content: string | Uint8Array, name = "movimientos.csv") => chooseFile(page, content, name, "text/csv");

test("importa el CSV del banco, avisa de lo repetido, enseña el saldo y se deshace entero", async ({ page }) => {
  const tag = Date.now().toString(36);
  const account = `Nómina ${tag}`;
  const main = page.locator("main");
  await createAccount(page, account, "1000");

  // Un gasto apuntado a mano que también está en el extracto.
  await page.goto("/app/movimientos?nuevo=gasto");
  const form = page.getByRole("dialog");
  await form.getByLabel("Sale de").selectOption({ label: account });
  await form.getByLabel("Importe").fill("23,45");
  await form.getByRole("radio", { name: "Supermercado" }).click();
  await form.getByLabel(/^Comercio/).fill(`Colmado Ñandú ${tag}`);
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();

  await main.getByRole("link", { name: "Importar movimientos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Importar movimientos" })).toBeVisible();

  // Windows-1252, punto y coma, coma decimal y cabecera del banco antes de la tabla.
  const csv = [
    "Titular;PERSONA INVENTADA",
    "",
    "Fecha operación;Fecha valor;Concepto;Importe;Saldo",
    `${day(0)};${day(0)};COMPRA TARJ. COLMADO ÑANDÚ ${tag};-23,45;1.976,55`,
    `${day(0)};${day(0)};TRANSFERENCIA NÓMINA ${tag};1.500,00;2.000,00`,
    `${day(1)};${day(1)};COMPRA TARJ. COLMADO ÑANDÚ ${tag};-10,05;500,00`,
    `fecha rara;${day(1)};CAFÉ;-1,20;510,05`,
  ].join("\r\n");
  await chooseCsv(page, Buffer.from(csv, "latin1"));

  await expect(main.getByText("Fecha: Fecha operación")).toBeVisible();
  await main.getByLabel("Cuenta de destino").selectOption({ label: account });
  // La fila ya apuntada viene desmarcada, y la otra compra sugiere su categoría.
  const rows = main.getByRole("listitem");
  await expect(rows.filter({ hasText: "Ya apuntado" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Ya apuntado" }).getByRole("checkbox")).not.toBeChecked();
  await expect(rows.filter({ hasText: "10,05" })).toContainText("Supermercado (sugerida)");
  await expect(main.getByText(`TRANSFERENCIA NÓMINA ${tag}`)).toBeVisible();
  await main.getByRole("button", { name: /^Con error/ }).click();
  await expect(rows.filter({ hasText: "No entendemos la fecha" })).toContainText("CAFÉ");
  await main.getByRole("button", { name: /^Todos/ }).click();

  await expect(page.getByTestId("import-totals")).toContainText(/1\.?500,00/);
  await expect(page.getByTestId("import-totals")).toContainText("10,05");

  // Cuenta creada hoy: se propone que su saldo ya incluía estos movimientos, y se puede cambiar.
  const balance = page.getByTestId("import-balance");
  await expect(main.getByRole("radio", { name: "Todos" })).toBeChecked();
  await expect(balance).toHaveText(/976,55.*976,55/);
  await main.getByRole("radio", { name: "Hasta un día" }).click();
  await main.getByLabel("Ya incluidos hasta").fill(iso(1));
  await expect(balance).toHaveText(/976,55.*2\.?476,55/);
  await main.getByLabel("Ya incluidos hasta").fill("");
  await expect(main.getByRole("button", { name: "Importar 2 movimientos" })).toBeDisabled();
  await main.getByRole("radio", { name: "No", exact: true }).click();
  await expect(balance).toHaveText(/976,55.*2\.?466,50/);

  await main.getByRole("button", { name: "Importar 2 movimientos" }).click();
  await expect(main.getByText("Importado: 2 movimientos")).toBeVisible();
  await main.getByRole("link", { name: "Ver movimientos" }).click();
  await expect(main.getByText("3 movimientos", { exact: true }).last()).toBeVisible();
  await page.goto("/app/cuentas");
  await expect(main.getByRole("link", { name: new RegExp(account) })).toContainText(/2\.?466,50/);

  // El mismo archivo otra vez: todo sale repetido.
  await page.goto("/app/movimientos/importar");
  await chooseCsv(page, Buffer.from(csv, "latin1"));
  await main.getByLabel("Cuenta de destino").selectOption({ label: account });
  await expect(main.getByRole("button", { name: "Nada que importar" })).toBeDisabled();
  await main.getByRole("button", { name: "Quitar este archivo" }).click();

  await main.getByRole("button", { name: "Deshacer importación" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByText("Importación deshecha").first()).toBeVisible();
  await expect(main.getByText("Última importación")).toBeHidden();
  await page.goto("/app/cuentas");
  await expect(main.getByRole("link", { name: new RegExp(account) })).toContainText("976,55");
});

test("se pueden corregir las columnas y las categorías antes de guardar", async ({ page }) => {
  const tag = Date.now().toString(36);
  const main = page.locator("main");
  await page.goto("/app/movimientos/importar");

  // Cargo y abono en columnas separadas, sin cabecera: no se puede saber cuál es cuál.
  await chooseCsv(page, [`${day(3)},Librería ${tag},12.50,`, `${day(4)},Librería ${tag},7.25,`, `${day(5)},Devolución ${tag},,3.00`].join("\n"));
  const header = main.getByRole("button", { name: /Columnas del archivo/ });
  if ((await header.getAttribute("aria-expanded")) === "false") await header.click();
  await main.getByRole("radio", { name: "Cargo y abono" }).click();
  await main.getByLabel("Cargo", { exact: true }).selectOption("2");
  await main.getByLabel("Abono", { exact: true }).selectOption("3");
  await main.getByLabel("Concepto", { exact: true }).selectOption("1");
  if ((await main.getByLabel("Cuenta de destino").count()) > 0) await main.getByLabel("Cuenta de destino").selectOption("");

  const totals = page.getByTestId("import-totals");
  await expect(totals).toContainText("19,75");
  await expect(totals).toContainText("3,00");

  // La categoría se cambia en todas las filas del comercio.
  await main.getByRole("button", { name: new RegExp(`Cambiar categoría de Librería ${tag}`) }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("Se aplica a sus 2 movimientos");
  await sheet.getByRole("radio", { name: "Educación" }).click();
  await expect(sheet).toBeHidden();
  await expect(main.getByRole("listitem").filter({ hasText: "Educación" })).toHaveCount(2);

  await main.getByRole("checkbox", { name: new RegExp(`Devolución ${tag}`) }).click();
  await main.getByRole("button", { name: "Importar 2 movimientos" }).click();
  await expect(main.getByText("Importado: 2 movimientos")).toBeVisible();
  await main.getByRole("button", { name: "Deshacer importación" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(main.getByRole("button", { name: "Elegir archivo" })).toBeVisible();
});

test("el CSV que exporta Velora se reconoce sin tocar nada", async ({ page }) => {
  const tag = Date.now().toString(36);
  const main = page.locator("main");
  await page.goto("/app/movimientos?nuevo=gasto");
  const form = page.getByRole("dialog");
  await form.getByLabel("Importe").fill("6,40");
  await form.getByRole("radio", { name: "Supermercado" }).click();
  await form.getByLabel(/^Comercio/).fill(`Frutería ${tag}`);
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();

  const exported = await page.request.get("/api/export?format=csv");
  expect(exported.ok()).toBeTruthy();
  await page.goto("/app/movimientos/importar");
  await chooseCsv(page, await exported.body(), "velora.csv");
  // Con varias cuentas en el archivo se importa una cada vez; aquí se miran todas.
  const fileAccount = main.getByLabel("Cuenta del archivo");
  if ((await fileAccount.count()) > 0) await fileAccount.selectOption({ label: "Todas" });
  await expect(main.getByRole("button", { name: /^Con error/ })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Nada que importar" })).toBeDisabled();
  await expect(main.getByRole("listitem").filter({ hasText: `Frutería ${tag}` })).toContainText("Supermercado");
});

test("un archivo con varias cuentas se importa una cada vez, cada una en la suya", async ({ page }) => {
  const tag = Date.now().toString(36);
  const account = `Ahorro ${tag}`;
  const main = page.locator("main");
  await createAccount(page, account, "500");
  await page.goto("/app/movimientos/importar");
  await chooseCsv(page, ["Fecha;Concepto;Importe;Cuenta", `${day(2)};Uno ${tag};-1,01;ES00 INVENTADA`, `${day(2)};Dos ${tag};-2,02;${account}`, `${day(2)};Tres ${tag};-3,03;`].join("\n"));

  const destination = main.getByLabel("Cuenta de destino").locator("option:checked");
  const fileAccount = main.getByLabel("Cuenta del archivo");
  // Un IBAN no es el nombre de ninguna cuenta: se propone la principal.
  await expect(destination).not.toHaveText("Sin cuenta");
  await expect(main.getByRole("listitem")).toHaveCount(1);
  await fileAccount.selectOption({ label: account });
  await expect(destination).toHaveText(account);
  await expect(main.getByRole("listitem")).toContainText(`Dos ${tag}`);
  await fileAccount.selectOption({ label: "Sin cuenta" });
  await expect(destination).toHaveText("Sin cuenta");
  await expect(main.getByRole("listitem")).toContainText(`Tres ${tag}`);
});

test("pregunta qué son los importes positivos cuando el archivo no lo dice", async ({ page }) => {
  const tag = Date.now().toString(36);
  const main = page.locator("main");
  const totals = page.getByTestId("import-totals");
  const question = main.getByRole("radiogroup", { name: "¿Qué son los importes en positivo?" });
  await page.goto("/app/movimientos/importar");

  const transfer = amount();
  // Una cuenta con saldo en la que solo ha entrado dinero.
  await chooseCsv(page, ["Fecha;Concepto;Importe;Saldo", `${day(2)};TRASPASO RECIBIDO ${tag};${transfer};900.000,00`].join("\n"));
  await expect(question.getByRole("radio", { name: "Ingresos" })).toBeChecked();
  await expect(totals.locator("dd").first()).toHaveText(money(transfer));
  await main.getByRole("button", { name: "Quitar este archivo" }).click();

  const [purchase, unnamed, payment] = [amount(), amount(), amount()];
  // Una tarjeta: compras en positivo y el pago en negativo. La categoría elegida para una fila sin
  // comercio no se queda puesta al pasar de ingreso a gasto.
  await chooseCsv(page, ["Fecha;Comercio;Importe", `${day(2)};Tienda ${tag};${purchase}`, `${day(2)};;${unnamed}`, `${day(1)};Recibo ${tag};-${payment}`].join("\n"));
  await expect(question.getByRole("radio", { name: "Ingresos" })).toBeChecked();
  await main.getByRole("button", { name: /^Cambiar categoría de Otros/ }).click();
  await page.getByRole("dialog").getByRole("radio", { name: "Nómina" }).click();
  await question.getByRole("radio", { name: "Gastos" }).click();
  await expect(totals.locator("dd").first()).toHaveText(money(payment));
  await expect(main.getByRole("listitem").filter({ hasText: "Otros gastos" })).toHaveCount(2);
  if ((await main.getByLabel("Cuenta de destino").count()) > 0) await main.getByLabel("Cuenta de destino").selectOption("");
  await main.getByRole("button", { name: "Importar 3 movimientos" }).click();
  await expect(main.getByText("Importado: 3 movimientos")).toBeVisible();
});

test("si se pierde la respuesta o hay otra pestaña, no se duplica nada", async ({ page }) => {
  const tag = Date.now().toString(36);
  const main = page.locator("main");
  const file = (name: string) => ["Fecha;Concepto;Importe", `${day(2)};${name} uno ${tag};-${amount()}`, `${day(2)};${name} dos ${tag};-${amount()}`].join("\n");
  const save = (n: number) => main.getByRole("button", { name: new RegExp(`^Importar ${n} movimiento`) });
  const alert = main.getByRole("alert");

  const other = await page.context().newPage();
  await other.goto("/app/movimientos/importar");
  await page.goto("/app/movimientos/importar");
  const first = file("A");
  await chooseCsv(other, first);
  await chooseCsv(page, first);

  // El servidor guarda, pero la respuesta no llega.
  await page.route("**/movimientos/importar", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await save(2).click();
  await expect(alert).toContainText("no se duplicará nada");
  await page.unroute("**/movimientos/importar");

  // Con una fila menos ya no es el mismo envío; tal cual, sí.
  const second = main.getByRole("checkbox", { name: new RegExp(`A dos ${tag}`) });
  await second.click();
  await save(1).click();
  await expect(alert).toContainText("ya se guardó en el primer intento");
  await second.click();
  await save(2).click();
  await expect(main.getByText("Importado: 2 movimientos")).toBeVisible();

  // La otra pestaña tenía el mismo archivo abierto desde antes.
  await other.locator("main").getByRole("button", { name: "Importar 2 movimientos" }).click();
  await expect(other.locator("main").getByRole("alert")).toContainText("Recárgala");
  await other.close();

  // Y desde la primera se puede seguir con otro archivo sin recargar.
  await main.getByRole("button", { name: "Importar otro archivo" }).click();
  await chooseCsv(page, file("B"));
  await save(2).click();
  await expect(main.getByText("Importado: 2 movimientos")).toBeVisible();
  await page.goto(`/app/movimientos?periodo=todo&q=${tag}`);
  await expect(main.getByText("4 movimientos", { exact: true }).last()).toBeVisible();
});

/** Una fecha como la guarda una hoja de cálculo: días desde 1900. */
const serial = (daysAgo: number) => Date.parse(`${iso(daysAgo)}T00:00:00Z`) / 86_400_000 + 25_569;

type Rows = (string | number | null)[][];

/** Libro inventado. Los números de la primera columna son fechas. */
function workbook(sheets: Record<string, Rows>, bookType: "xlsx" | "xls" = "xlsx"): Buffer {
  const book = utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = utils.aoa_to_sheet(rows);
    for (const [ref, cell] of Object.entries(sheet)) if (/^A\d/.test(ref) && cell.t === "n") cell.z = "dd/mm/yyyy";
    utils.book_append_sheet(book, sheet, name);
  }
  return write(book, { type: "buffer", bookType }) as Buffer;
}

test("un Excel con varias hojas se importa de principio a fin y se puede deshacer", async ({ page }) => {
  const tag = Date.now().toString(36);
  const account = `Excel ${tag}`;
  const main = page.locator("main");
  const rows = main.getByRole("listitem");
  await createAccount(page, account, "1000");

  const [rent, wage, card] = [amount(), amount(), amount()];
  const cents = (value: string) => Number(value.replace(",", "."));
  const file = workbook({
    Resumen: [["BANCO INVENTADO"], ["Saldo disponible", 1234.5]],
    Cuenta: [
      ["BANCO INVENTADO"],
      ["Titular", "PERSONA INVENTADA"],
      [],
      ["Fecha operación", "Fecha valor", "Concepto", "Importe", "Saldo"],
      [serial(1), day(1), `ALQUILER ${tag}`, -cents(rent), 900],
      [serial(2), day(2), `NÓMINA ${tag}`, cents(wage), 1200],
      [serial(3), day(3), `Agua ${tag}`, 0, 900],
      ["Total", null, null, 4321, null],
    ],
    Tarjeta: [["Fecha", "Comercio", "Cargo", "Abono"], [serial(4), `Tienda ${tag}`, cents(card), null]],
  });

  await page.goto("/app/movimientos/importar");
  await chooseFile(page, file, "movimientos.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  // La hoja con más movimientos primero; el resumen no tiene ninguno.
  const sheet = main.getByLabel("Hoja del archivo");
  await expect(sheet.locator("option")).toHaveCount(2);
  await expect(sheet.locator("option:checked")).toContainText("Cuenta");
  await expect(rows.filter({ hasText: `ALQUILER ${tag}` })).toContainText(rent.slice(-6));
  await main.getByRole("button", { name: /^Con error/ }).click();
  await expect(rows.filter({ hasText: "Fila 8" })).toBeVisible();
  await main.getByRole("button", { name: /^Todos/ }).click();

  await sheet.selectOption({ index: 1 });
  await expect(rows.filter({ hasText: `Tienda ${tag}` })).toBeVisible();
  await expect(sheet).toBeFocused();
  await sheet.selectOption({ index: 0 });

  await main.getByLabel("Cuenta de destino").selectOption({ label: account });
  await expect(page.getByTestId("import-totals").locator("dd").first()).toHaveText(money(wage));
  await main.getByRole("button", { name: "Importar 2 movimientos" }).click();
  await expect(main.getByText("Importado: 2 movimientos")).toBeVisible();

  // El mismo extracto, ahora en .xls: ya está todo apuntado.
  await main.getByRole("button", { name: "Importar otro archivo" }).click();
  const again = workbook({ Cuenta: [["Fecha", "Concepto", "Importe", "Saldo"], [serial(1), `ALQUILER ${tag}`, -cents(rent), 900], [serial(2), `NÓMINA ${tag}`, cents(wage), 1200]] }, "xls");
  await chooseFile(page, again, "movimientos.xls", "application/vnd.ms-excel");
  await main.getByLabel("Cuenta de destino").selectOption({ label: account });
  await expect(main.getByRole("button", { name: "Nada que importar" })).toBeDisabled();
  await main.getByRole("button", { name: "Quitar este archivo" }).click();

  await main.getByRole("button", { name: "Deshacer importación" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByText("Importación deshecha").first()).toBeVisible();
  await page.goto(`/app/movimientos?periodo=todo&q=${tag}`);
  await expect(main.getByText(`ALQUILER ${tag}`)).toHaveCount(0);
});

/** Una página de extracto inventado, con las fechas sin año, como en muchos PDF. */
function statementPage(tag: string, movements: readonly { daysAgo: number; concept: string; debit?: string; credit?: string }[]): PdfText[] {
  const title = (x: number, text: string): PdfText => ({ x, y: 120, text });
  return [
    { x: 40, y: 40, text: "BANCO INVENTADO S.A.", size: 14 },
    { x: 40, y: 70, text: `Extracto del ${day(20)} al ${day(0)}` },
    title(40, "Fecha"),
    title(110, "Concepto"),
    rightAligned(380, 120, "Cargo"),
    rightAligned(460, 120, "Abono"),
    rightAligned(540, 120, "Saldo"),
    ...movements.flatMap(({ daysAgo, concept, debit, credit }, i) => {
      const y = 140 + i * 24;
      return [
        { x: 40, y, text: day(daysAgo).slice(0, 5) },
        { x: 110, y, text: `${concept} ${tag}` },
        { x: 110, y: y + 10, text: `Ref. ${i}` },
        ...(debit ? [rightAligned(380, y, debit)] : []),
        ...(credit ? [rightAligned(460, y, credit)] : []),
        rightAligned(540, y, "1.000,00"),
      ];
    }),
    { x: 40, y: 800, text: "Página 1 de 1" },
  ];
}

test("un PDF con texto se importa de principio a fin", async ({ page }) => {
  const tag = Date.now().toString(36);
  const main = page.locator("main");
  const rows = main.getByRole("listitem");
  const totals = page.getByTestId("import-totals");
  const [light, bizum] = [amount(), amount()];
  await page.goto("/app/movimientos/importar");

  const uploads: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") uploads.push(request.url());
  });
  await chooseFile(page, makePdf([statementPage(tag, [{ daysAgo: 1, concept: "RECIBO LUZ", debit: light }, { daysAgo: 3, concept: "BIZUM RECIBIDO", credit: bizum }])]), "extracto.pdf", "application/pdf");

  // Las filas se han deducido por su sitio en la página: se avisa antes de guardar.
  await expect(main.getByText("Compara los importes con el documento antes de importar.")).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(`RECIBO LUZ ${tag} Ref. 0`);
  await expect(totals.locator("dd").first()).toHaveText(money(bizum));
  await expect(totals).toContainText(light.slice(-6));
  expect(uploads.filter((url) => url.includes("importar"))).toEqual([]);

  if ((await main.getByLabel("Cuenta de destino").count()) > 0) await main.getByLabel("Cuenta de destino").selectOption("");
  await main.getByRole("button", { name: "Importar 2 movimientos" }).click();
  await expect(main.getByText("Importado: 2 movimientos")).toBeVisible();
  await page.goto(`/app/movimientos?periodo=todo&q=${tag}`);
  await expect(main.getByText("2 movimientos", { exact: true }).last()).toBeVisible();

  await page.goto("/app/movimientos/importar");
  await main.getByRole("button", { name: "Deshacer importación" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByText("Importación deshecha").first()).toBeVisible();
});

test("explica por qué no puede leer un archivo", async ({ page }) => {
  const main = page.locator("main");
  const alert = main.getByRole("alert");
  await page.goto("/app/movimientos/importar");
  const cases: [content: string | Uint8Array, name: string, message: string][] = [
    [makePdf([[]]), "escaneado.pdf", "es una imagen escaneada"],
    [makePdf([[{ x: 40, y: 40, text: "Secreto" }]], { locked: true }), "protegido.pdf", "tiene contraseña"],
    ["%PDF-1.7 inventado", "roto.pdf", "incompleto o dañado"],
    [makePdf([[{ x: 40, y: 40, text: "Condiciones del contrato" }]]), "contrato.pdf", "No encontramos movimientos"],
    [workbook({ Hoja: [["Lista de la compra"], ["Pan"]] }), "compra.xlsx", "No encontramos movimientos"],
    ["", "vacio.csv", "está vacío"],
  ];
  for (const [content, name, message] of cases) {
    await chooseFile(page, content, name);
    await expect(alert).toContainText(message);
  }
});

test.describe("sin service worker", () => {
  // Con él puesto, las descargas no pasan por la página y no se pueden cortar desde aquí.
  test.use({ serviceWorkers: "block" });

  test("sin conexión no culpa al archivo de no poder descargar el lector", async ({ page }) => {
    const alert = page.locator("main").getByRole("alert");
    await page.goto("/app/movimientos/importar");
    await page.waitForLoadState("networkidle");
    await page.route("**/_next/static/**", (route) => route.abort());
    await chooseFile(page, workbook({ Hoja: [["Fecha", "Importe"], ["01/12/2026", 1]] }), "movimientos.xlsx");
    await expect(alert).toContainText("Comprueba tu conexión");
  });
});

import { expect, test, type Page } from "@playwright/test";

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

async function chooseCsv(page: Page, content: string | Buffer, name = "movimientos.csv") {
  const input = page.getByLabel("Archivo CSV");
  await expect(async () => {
    await input.setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(content) });
    // La página vacía el campo al leerlo: si sigue lleno, aún no estaba lista.
    expect(await input.evaluateAll((inputs) => inputs.every((i) => !(i as HTMLInputElement).value))).toBe(true);
  }).toPass();
}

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

  await main.getByRole("link", { name: "Importar CSV" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Importar CSV" })).toBeVisible();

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

  await chooseCsv(page, "%PDF-1.7 inventado", "extracto.pdf");
  await expect(main.getByRole("alert")).toContainText("No leemos PDF");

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

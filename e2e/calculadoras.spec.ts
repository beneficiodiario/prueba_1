import { expect, test, type Page } from "@playwright/test";
import { dismissCookieNotice, STORAGE_WITHOUT_SESSION } from "./helpers";

/**
 * Calculadoras públicas, sin sesión. Las cifras esperadas están hechas a mano o con un cálculo aparte
 * (ver `src/features/calculators/calculators.test.ts`).
 */
test.use({ storageState: STORAGE_WITHOUT_SESSION });

const PATHS = ["/calculadoras", "/calculadoras/hipoteca", "/calculadoras/modelo-721", "/calculadoras/ganancias-fifo"];

/** Intl separa el importe del símbolo con un espacio duro. */
const euros = (amount: string) => new RegExp(`${amount.replace(/[.]/g, "\\.")}\\s€`);

/** Lo que se lee en voz alta. Va suelto en la tarjeta: en la página hay más regiones como esta. */
const announced = (page: Page) => page.locator('section[aria-labelledby="calc-title"] > p[role="status"]');

test("la hipoteca calcula la cuota, los intereses y qué pasa al adelantar dinero", async ({ page }) => {
  await page.goto("/calculadoras/hipoteca");
  await dismissCookieNotice(page);
  await expect(page.getByRole("heading", { level: 1, name: "Calculadora de hipoteca" })).toBeVisible();
  await expect(page.getByText("lo que escribes no se envía ni se guarda").first()).toBeVisible();

  const result = page.getByTestId("mortgage-result");
  await expect(result).toContainText(euros("711,32"));
  await expect(result).toContainText(euros("63.394,69"));

  // Solo con el teclado, y con coma decimal.
  await page.getByLabel("Lo que pides o te queda por pagar").focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("1200");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Interés anual, en %")).toBeFocused();
  await page.keyboard.type("12,0");
  await page.keyboard.press("Tab");
  await page.keyboard.type("0,25");
  await expect(result).toContainText(euros("408,03"));
  await expect(result).toContainText(euros("24,08"));
  await expect(announced(page)).toHaveText(/Cuota: 408,03\s€ al mes\. Intereses: 24,08\s€\./);

  // Al 0 % no hay intereses.
  await page.getByLabel("Lo que pides o te queda por pagar").fill("150000");
  await page.getByLabel("Interés anual, en %").fill("0");
  await page.getByLabel("Años", { exact: true }).fill("25");
  await expect(result).toContainText(euros("500,00"));
  await expect(result).toContainText(euros("0,00"));

  await page.getByLabel("Interés anual, en %").fill("3");
  await page.getByLabel("Cuánto adelantas").fill("20000");
  await page.getByLabel("Cuándo").selectOption({ label: "Dentro de 5 años" });
  const extra = page.getByTestId("prepayment-result");
  await expect(extra).toContainText("4 años");
  await expect(extra).toContainText(euros("14.308,90"));
  await expect(extra).toContainText(euros("600,40"));
  await expect(extra).toContainText(euros("6.620,67"));

  // Adelantarlo todo, con la comisión máxima de un tipo fijo.
  await page.getByLabel("Cuánto adelantas").fill("999999");
  await page.getByLabel("Comisión, en %").fill("2");
  await expect(extra.getByRole("heading", { name: "Terminas la hipoteca" })).toBeVisible();
  await expect(extra).toContainText(euros("128.258,00"));
  await expect(extra).toContainText(euros("2.565,16"));

  await page.getByText("Cuadro de amortización por años").click();
  await expect(page.getByRole("row", { name: /^1 / })).toContainText(/4\.444\s€/);
  await page.getByRole("radio", { name: "Con el adelanto" }).click();
  await expect(page.getByRole("row", { name: /^6 / })).toContainText(/128\.258\s€/);
  await expect(page.getByRole("row", { name: /^7 / })).toHaveCount(0);

  // Un dato que no vale se explica junto al campo y se deja de dar un resultado.
  await page.getByLabel("Interés anual, en %").fill("45");
  await expect(page.getByLabel("Interés anual, en %")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Entre 0 y 30, por ejemplo 2,75.")).toBeVisible();
  await expect(result).toHaveCount(0);
});

test("el modelo 721 distingue lo que cuenta y no toca justo en el límite", async ({ page }) => {
  await page.goto("/calculadoras/modelo-721");
  await dismissCookieNotice(page);
  const abroad = page.getByLabel("Criptomonedas en plataformas de fuera de España");
  const result = page.getByTestId("form721-result");

  await abroad.fill("50000");
  await page.getByLabel("Criptomonedas en tu propia wallet").fill("90000");
  await expect(result.getByRole("heading")).toHaveText("No te toca presentarlo");
  await expect(result).toContainText(/Estás justo en 50\.000,00\s€/);
  await expect(result).toContainText(euros("90.000,00"));

  await abroad.fill("50000,01");
  await expect(result.getByRole("heading")).toHaveText("Sí, te toca presentarlo");
  await expect(result).toContainText(/Del 1 de enero al 31 de marzo de 20\d\d/);
  await expect(announced(page)).toContainText("Sí, te toca presentarlo");

  // Con una declaración anterior cuenta la subida, y dejar de tener algo declarado.
  await page.getByRole("checkbox", { name: "Ya presenté el modelo 721 algún año" }).check();
  await expect(result).toContainText("Falta el valor de tu última declaración");
  await page.getByLabel("Valor total que declaraste la última vez").fill("60000");
  await abroad.fill("80000");
  await expect(result.getByRole("heading")).toHaveText("No te toca presentarlo");
  await abroad.fill("80000,01");
  await expect(result.getByRole("heading")).toHaveText("Sí, te toca presentarlo");
  await abroad.fill("1000");
  await expect(result.getByRole("heading")).toHaveText("No te toca presentarlo");
  await page.getByRole("checkbox", { name: "Ya no tengo alguna de las monedas que declaré" }).check();
  await expect(result.getByRole("heading")).toHaveText("Sí, te toca presentarlo");
});

test("las ganancias por FIFO salen de lo escrito, del ejemplo y de lo pegado", async ({ page }) => {
  await page.goto("/calculadoras/ganancias-fifo");
  await dismissCookieNotice(page);
  const result = page.getByTestId("fifo-result");
  await expect(result).toContainText("Apunta tus compras y al menos una venta");

  await page.getByRole("button", { name: "Ver un ejemplo" }).click();
  await expect(result).toContainText(/Ganas 620,50\s€/);
  await expect(result).toContainText(/5 del 5 mar 2024, que costaron 757,50\s€/);
  await expect(result).toContainText(/Te quedan 5 unidades sin vender, que costaron 757,50\s€/);
  await expect(announced(page)).toHaveText(/En 2025 ganas 620,50\s€\./);

  // Sin la primera compra faltan unidades; se puede deshacer.
  await page.getByRole("button", { name: "Quitar la operación 1" }).click();
  await expect(result).toContainText("Faltan compras para 5 unidades");
  await expect(result).toContainText(/Ganas 873,00\s€/);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(result).toContainText(/Ganas 620,50\s€/);

  // Un separador dudoso se pregunta al salir de la fila, y esa fila no cuenta.
  await page.getByLabel("Unidades").first().fill("1.234");
  await page.getByRole("button", { name: "Añadir operación" }).focus();
  await expect(page.getByText("¿Son miles o decimales?")).toBeVisible();
  await expect(result).toContainText("Hay una operación sin terminar o con un dato que corregir");

  // La operación nueva recibe el foco.
  await page.getByRole("button", { name: "Añadir operación" }).click();
  await expect(page.getByLabel("Fecha").last()).toBeFocused();
  await page.getByRole("button", { name: "Borrar todo" }).click();

  await page.getByText("Pegar varias de golpe").click();
  const paste = page.getByLabel("Una operación por línea");
  await paste.fill("01/02/2024;compra;100;1000\n01/10/2025;regalo;100;700");
  await page.getByRole("button", { name: "Añadir estas operaciones" }).click();
  await expect(paste).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Línea 2: no dice si es compra o venta.").first()).toBeVisible();
  await expect(result).toContainText("Apunta tus compras y al menos una venta");

  await paste.fill("01/02/2024\tcompra\t100\t1.000,00\n01/10/2025\tventa\t100\t700\n15/11/2025\tcompra\t60\t450");
  await page.getByRole("button", { name: "Añadir estas operaciones" }).click();
  await expect(result).toContainText(/Pierdes 300,00\s€/);
  await expect(result).toContainText("Compraste 60 unidades iguales a menos de dos meses de esta venta");
  await page.getByLabel("Qué has vendido").selectOption({ label: "Criptomonedas" });
  await expect(result).toContainText("No hemos encontrado un criterio oficial");
});

test("nada de lo que se escribe sale del navegador ni se guarda", async ({ page, context }) => {
  await page.goto("/calculadoras/ganancias-fifo");
  await dismissCookieNotice(page);
  const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  const before = { storage: await stored(), cookies: await context.cookies() };

  await page.getByText("Pegar varias de golpe").click();
  await page.getByLabel("Una operación por línea").fill("10/01/2024;compra;7,7531;98765,43\n10/06/2025;venta;7,7531;123456,78");
  await page.getByRole("button", { name: "Añadir estas operaciones" }).click();
  await expect(page.getByTestId("fifo-result")).toContainText(euros("24.691,35"));
  await expect(announced(page)).toHaveText(/24\.691,35/);

  expect(sent.filter((request) => /7[.,]7531|98765|123456|9876543|12345678/.test(request))).toEqual([]);
  expect(await stored()).toBe(before.storage);
  expect(await context.cookies()).toEqual(before.cookies);
  await page.reload();
  await expect(page.getByTestId("fifo-result")).toContainText("Apunta tus compras y al menos una venta");
});

test("caben en la pantalla, están enlazadas y hablan inglés", async ({ page, context, baseURL }) => {
  await page.goto("/seguimiento-de-inversiones");
  await dismissCookieNotice(page);
  await page.getByRole("navigation", { name: "Más funciones" }).getByRole("link", { name: "Calculadora del modelo 721" }).click();
  await expect(page).toHaveURL(/\/calculadoras\/modelo-721$/);
  await page.getByRole("contentinfo").getByRole("link", { name: "Todas las calculadoras" }).click();
  await expect(page).toHaveURL(/\/calculadoras$/);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);

  for (const lang of ["es", "en"]) {
    await context.addCookies([{ name: "velora-lang", value: lang, url: baseURL }]);
    for (const path of PATHS) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("lang", new RegExp(`^${lang}`));
      const outside = await page.evaluate(() => {
        const wide = document.documentElement.scrollWidth > document.documentElement.clientWidth ? ["página"] : [];
        const fields = [...document.querySelectorAll("section[aria-labelledby='calc-title'] :is(input, select, fieldset, dl)")];
        const card = document.querySelector("section[aria-labelledby='calc-title']")?.getBoundingClientRect();
        return [...wide, ...fields.filter((el) => card && el.getBoundingClientRect().right > card.right - 15).map((el) => el.outerHTML.slice(0, 80))];
      });
      expect(outside, `${path} (${lang})`).toEqual([]);
    }
  }
  await expect(page.getByRole("heading", { level: 1, name: "What you made on each sale, using FIFO" })).toBeVisible();
});

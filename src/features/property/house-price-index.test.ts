import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "@/test/db";
import { clearCacheMemo } from "@/server/market/cache";
import { getHousePriceIndexes, parseSeries, resetHousePriceRetries } from "./house-price-index";

const MADRID = "IPV1437";
const DAY = 24 * 60 * 60_000;
const now = Date.parse("2026-12-15T10:00:00Z");

const row = (Anyo: number, FK_Periodo: number, Valor: number | null, Secreto = false) => ({ Fecha: 0, FK_TipoDato: 1, FK_Periodo, Anyo, Valor, Secreto });
const series = (COD: string, last = 112.4) => ({ COD, Nombre: "Índice", Data: [row(2026, 21, last), row(2026, 20, 108)] });

const reply = (body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });

describe("serie del INE", () => {
  it("lee los trimestres en orden y descarta lo que no se puede usar", () => {
    const json = { COD: MADRID, Data: [row(2026, 21, 112.4), row(2026, 19, 105), row(2026, 20, null), row(2025, 22, 0), row(2025, 28, 90), row(2025, 21, 98, true)] };
    expect(parseSeries(json, MADRID)).toEqual([
      { quarter: "2026Q1", value: 105 },
      { quarter: "2026Q3", value: 112.4 },
    ]);
  });

  it("rechaza otra serie, una página de error o una serie vacía", () => {
    for (const json of [series("IPV1"), "<html>", null, { COD: MADRID }, { COD: MADRID, Data: [] }]) expect(parseSeries(json, MADRID)).toBeNull();
  });
});

describe("índice por comunidad", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(async () => {
    await setupTestDb();
    clearCacheMemo();
    resetHousePriceRetries();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("no pregunta nada si no hay ninguna vivienda que estimar", async () => {
    expect((await getHousePriceIndexes([], now)).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pregunta una vez por comunidad, solo con el código de la serie, y lo guarda un día", async () => {
    fetchMock.mockImplementation(async (url) => reply(series(/IPV\d+/.exec(String(url))![0])));
    const first = await getHousePriceIndexes(["MD", "MD", "CT"], now);
    expect(first.get("MD")).toEqual({ points: [{ quarter: "2026Q2", value: 108 }, { quarter: "2026Q3", value: 112.4 }], fetchedAt: now });
    expect(fetchMock.mock.calls.map(([url]) => String(url)).sort()).toEqual([
      `https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/${MADRID}?nult=200`,
      "https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/IPV1594?nult=200",
    ]);

    clearCacheMemo();
    expect((await getHousePriceIndexes(["MD"], now + DAY - 1)).get("MD")?.fetchedAt).toBe(now);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("si el INE falla sirve el último guardado y no insiste en cada visita", async () => {
    fetchMock.mockImplementation(async () => reply(series(MADRID)));
    await getHousePriceIndexes(["MD"], now);
    clearCacheMemo();
    fetchMock.mockImplementation(async () => new Response("<html>", { status: 500 }));
    const later = now + 3 * DAY;
    expect((await getHousePriceIndexes(["MD"], later)).get("MD")).toMatchObject({ fetchedAt: now });
    expect((await getHousePriceIndexes(["MD"], later + 60_000)).get("MD")).toMatchObject({ fetchedAt: now });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Pasado un rato vuelve a preguntar.
    fetchMock.mockImplementation(async () => reply(series(MADRID, 120)));
    expect((await getHousePriceIndexes(["MD"], later + 10 * 60_000)).get("MD")?.points.at(-1)?.value).toBe(120);
  });

  it("sin nada guardado y sin respuesta, la comunidad no aparece (y no se rompe)", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect((await getHousePriceIndexes(["MD"], now)).size).toBe(0);
  });
});

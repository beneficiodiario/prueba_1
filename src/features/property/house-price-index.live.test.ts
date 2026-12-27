import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb } from "@/test/db";
import { getHousePriceIndexes } from "./house-price-index";
import { REGIONS } from "./regions";

/**
 * Comprobación contra el INE. Solo se ejecuta con LIVE=1:
 *   LIVE=1 npx vitest run src/features/property/house-price-index.live.test.ts
 * Si falla por antigüedad, el INE ha cambiado de base: hay que actualizar los códigos de `regions.ts`.
 */
describe.skipIf(!process.env.LIVE)("INE en vivo", () => {
  beforeAll(setupTestDb);

  it("todas las comunidades tienen serie desde 2007 y con un dato de hace menos de nueve meses", async () => {
    const indexes = await getHousePriceIndexes(REGIONS.map((r) => r.id));
    const recent = new Date(Date.now() - 270 * 24 * 60 * 60_000);
    const oldest = `${recent.getUTCFullYear()}Q${Math.floor(recent.getUTCMonth() / 3) + 1}`;
    for (const { id, series } of REGIONS) {
      const points = indexes.get(id)?.points ?? [];
      expect(points[0]?.quarter, series).toBe("2007Q1");
      expect((points.at(-1)?.quarter ?? "") >= oldest, `${series}: ${points.at(-1)?.quarter}`).toBe(true);
    }
  });
});

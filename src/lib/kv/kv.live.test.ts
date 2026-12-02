import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { upstashCredentials, withPrefix } from "./index";
import { runKVContract } from "./kv.contract";
import { UpstashKV } from "./upstash";

/**
 * Comprobación contra Upstash Redis real. Solo se ejecuta con LIVE=1:
 *   LIVE=1 npx vitest run src/lib/kv/kv.live.test.ts
 * Usa un prefijo propio y borra todo lo que crea (unas 80 órdenes).
 */
describe.skipIf(!process.env.LIVE)("Upstash Redis real", () => {
  it("cumple el mismo contrato que el almacén en memoria", async () => {
    if (!upstashCredentials() && existsSync(".env.local")) process.loadEnvFile(".env.local");
    const credentials = upstashCredentials();
    expect(credentials, "faltan BD_DB_KV_REST_API_URL / BD_DB_KV_REST_API_TOKEN").not.toBeNull();
    const kv = withPrefix(new UpstashKV(credentials!.url, credentials!.token), `caudal:livetest:${Date.now().toString(36)}:`);
    try {
      await runKVContract(kv);
    } finally {
      const leftovers = await kv.keys("*");
      if (leftovers.length) await kv.del(...leftovers);
    }
  }, 120_000);

  it("rechaza un token incorrecto con un error claro y sin filtrar datos", async () => {
    if (!upstashCredentials() && existsSync(".env.local")) process.loadEnvFile(".env.local");
    const credentials = upstashCredentials()!;
    const bad = new UpstashKV(credentials.url, "token-que-no-existe");
    await expect(bad.get("x")).rejects.toThrow(/credenciales/);
  }, 30_000);
});

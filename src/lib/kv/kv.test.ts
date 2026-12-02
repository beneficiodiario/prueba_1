import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveDriver, resolvePrefix, upstashCredentials, withPrefix } from "./index";
import { runKVContract } from "./kv.contract";
import { MemoryKV } from "./memory";

describe("almacén en memoria", () => {
  it("cumple el contrato del almacén", async () => {
    await runKVContract(withPrefix(new MemoryKV(), "prueba:"));
  });

  it("el prefijo aísla entornos que comparten la misma base", async () => {
    const base = new MemoryKV();
    const local = withPrefix(base, "caudal:local:");
    const prod = withPrefix(base, "caudal:");
    await local.set("u:1:settings", { baseCurrency: "USD" });
    expect(await prod.get("u:1:settings")).toBeNull();
    expect(await local.keys("u:*")).toEqual(["u:1:settings"]);
    expect(await base.keys("*")).toEqual(["caudal:local:u:1:settings"]);
  });

  it("los valores caducan", async () => {
    const kv = new MemoryKV();
    await kv.set("efimero", 1, { ex: 0.05 });
    expect(await kv.get("efimero")).toBe(1);
    await new Promise((r) => setTimeout(r, 80));
    expect(await kv.get("efimero")).toBeNull();
    expect(await kv.keys("*")).toEqual([]);
  });

  it("con fichero, los datos sobreviven a un reinicio", async () => {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), "caudal-kv-")), "kv.json");
    const first = new MemoryKV(file);
    await first.set("a", { n: 1 });
    await first.hset("t", { r1: { id: "r1" } });
    await first.sadd("s", "x");
    first.flush();
    expect(JSON.parse(readFileSync(file, "utf8"))).toHaveProperty("a");

    const second = new MemoryKV(file);
    expect(await second.get("a")).toEqual({ n: 1 });
    expect(await second.hget("t", "r1")).toEqual({ id: "r1" });
    expect(await second.smembers("s")).toEqual(["x"]);
  });
});

describe("configuración del almacén", () => {
  it("lee las credenciales con el prefijo de Vercel o sin él", () => {
    expect(upstashCredentials({} as NodeJS.ProcessEnv)).toBeNull();
    expect(
      upstashCredentials({ BD_DB_KV_REST_API_URL: " https://x.upstash.io ", BD_DB_KV_REST_API_TOKEN: "t" } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ url: "https://x.upstash.io", token: "t" });
    expect(
      upstashCredentials({ KV_REST_API_URL: "https://y.upstash.io", KV_REST_API_TOKEN: "t2" } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ url: "https://y.upstash.io", token: "t2" });
    // Sin token no hay conexión.
    expect(upstashCredentials({ BD_DB_KV_REST_API_URL: "https://x.upstash.io" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });

  it("elige Upstash cuando hay credenciales y el fichero local cuando no", () => {
    expect(resolveDriver({} as NodeJS.ProcessEnv)).toBe("file");
    expect(
      resolveDriver({ BD_DB_KV_REST_API_URL: "https://x.upstash.io", BD_DB_KV_REST_API_TOKEN: "t" } as unknown as NodeJS.ProcessEnv),
    ).toBe("upstash");
    expect(
      resolveDriver({
        KV_DRIVER: "memory",
        BD_DB_KV_REST_API_URL: "https://x.upstash.io",
        BD_DB_KV_REST_API_TOKEN: "t",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe("memory");
  });

  it("normaliza el prefijo de claves", () => {
    expect(resolvePrefix({} as NodeJS.ProcessEnv)).toBe("caudal:");
    expect(resolvePrefix({ KV_PREFIX: "caudal:local" } as unknown as NodeJS.ProcessEnv)).toBe("caudal:local:");
    expect(resolvePrefix({ KV_PREFIX: "demo::" } as unknown as NodeJS.ProcessEnv)).toBe("demo:");
    expect(resolvePrefix({ KV_PREFIX: "  " } as unknown as NodeJS.ProcessEnv)).toBe("caudal:");
  });

  it("las vistas previas de Vercel no comparten claves con producción (salvo KV_PREFIX explícito)", () => {
    const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
    expect(resolvePrefix(env({ VERCEL_ENV: "preview" }))).toBe("caudal:preview:");
    expect(resolvePrefix(env({ VERCEL_ENV: "production" }))).toBe("caudal:");
    expect(resolvePrefix(env({ VERCEL_ENV: "development" }))).toBe("caudal:");
    expect(resolvePrefix(env({ VERCEL_ENV: "preview", KV_PREFIX: "caudal" }))).toBe("caudal:");
    expect(resolvePrefix(env({ VERCEL_ENV: "preview", KV_PREFIX: "pruebas:" }))).toBe("pruebas:");
    expect(resolvePrefix(env({ VERCEL_ENV: "preview", KV_PREFIX: " " }))).toBe("caudal:preview:");
  });

  it("incrby dentro de atomic va en el mismo bloque que el resto de escrituras", async () => {
    const kv = withPrefix(new MemoryKV(), "t:");
    await kv.atomic([
      { op: "set", key: "foto", value: "AAAA" },
      { op: "hset", key: "indice", field: "foto", value: 4 },
      { op: "incrby", key: "total", by: 4 },
    ]);
    expect(await kv.get("total")).toBe(4);
    await kv.atomic([
      { op: "del", key: "foto" },
      { op: "hdel", key: "indice", field: "foto" },
      { op: "incrby", key: "total", by: -4 },
    ]);
    expect(await kv.get("total")).toBe(0);
    expect(await kv.exists("foto")).toBe(false);
    expect(await kv.hlen("indice")).toBe(0);
  });
});

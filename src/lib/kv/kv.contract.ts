import { expect } from "vitest";
import type { KV } from "./types";

/**
 * Contrato del almacén: las mismas comprobaciones valen para la implementación
 * en memoria y para Upstash Redis real. `kv` debe llegar ya con un prefijo propio.
 */
export async function runKVContract(kv: KV): Promise<void> {
  // Valores simples: todo va y vuelve como JSON, sin conversiones sorpresa.
  expect(await kv.get("nada")).toBeNull();
  expect(await kv.set("texto", "123")).toBe(true);
  expect(await kv.get("texto")).toBe("123");
  await kv.set("numero", 42);
  expect(await kv.get("numero")).toBe(42);
  await kv.set("objeto", { a: 1, b: ["x", null], c: "ñ € 漢" });
  expect(await kv.get("objeto")).toEqual({ a: 1, b: ["x", null], c: "ñ € 漢" });
  expect(await kv.mget(["texto", "nada", "numero"])).toEqual(["123", null, 42]);
  expect(await kv.exists("texto")).toBe(true);
  expect(await kv.exists("nada")).toBe(false);

  // NX y caducidad
  expect(await kv.set("texto", "otro", { nx: true })).toBe(false);
  expect(await kv.get("texto")).toBe("123");
  expect(await kv.set("efimero", 1, { ex: 60, nx: true })).toBe(true);
  expect(await kv.expire("efimero", 120)).toBe(true);
  expect(await kv.expire("nada", 120)).toBe(false);

  // getdel: solo un lector se lo lleva
  await kv.set("unico", { v: 1 });
  expect(await kv.getdel("unico")).toEqual({ v: 1 });
  expect(await kv.getdel("unico")).toBeNull();

  // Contador atómico
  expect(await kv.incr("contador", { ex: 60 })).toBe(1);
  expect(await kv.incr("contador", { ex: 60 })).toBe(2);
  const parallel = await Promise.all(Array.from({ length: 5 }, () => kv.incr("contador")));
  expect([...parallel].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7]);

  // Suma con signo y suelo opcional
  expect(await kv.incrby("bytes", 500)).toBe(500);
  expect(await kv.incrby("bytes", -200)).toBe(300);
  expect(await kv.get("bytes")).toBe(300);
  expect(await kv.incrby("bytes", -1000, { min: 0 })).toBe(0);
  expect(await kv.get("bytes")).toBe(0);
  expect(await kv.incrby("bytes", 0, { min: 0 })).toBe(0);
  expect(await kv.incrby("bytes-nuevo", 7, { min: 0 })).toBe(7);
  const sums = await Promise.all(Array.from({ length: 5 }, () => kv.incrby("bytes", 10)));
  expect(Math.max(...sums)).toBe(50);

  // Cerrojo: comparar y borrar
  await kv.set("cerrojo", "token-a");
  expect(await kv.compareAndDelete("cerrojo", "token-b")).toBe(false);
  expect(await kv.compareAndDelete("cerrojo", "token-a")).toBe(true);
  expect(await kv.exists("cerrojo")).toBe(false);

  // Hashes
  expect(await kv.hgetall("tabla")).toEqual({});
  expect(await kv.hvals("tabla")).toEqual([]);
  await kv.hset("tabla", { r1: { id: "r1", n: 1 }, r2: { id: "r2", n: 2 } });
  expect(await kv.hlen("tabla")).toBe(2);
  expect(await kv.hget("tabla", "r1")).toEqual({ id: "r1", n: 1 });
  expect(await kv.hget("tabla", "nada")).toBeNull();
  expect(await kv.hmget("tabla", ["r2", "nada"])).toEqual([{ id: "r2", n: 2 }, null]);
  expect((await kv.hkeys("tabla")).sort()).toEqual(["r1", "r2"]);
  expect(await kv.hsetnx("tabla", "r1", { id: "r1", n: 99 })).toBe(false);
  expect(await kv.hsetnx("tabla", "r3", { id: "r3", n: 3 })).toBe(true);
  expect(((await kv.hvals<{ n: number }>("tabla")).map((r) => r.n)).sort()).toEqual([1, 2, 3]);
  // Sustituir solo si existe: nunca crea filas (ni la tabla) que alguien acaba de borrar.
  expect(await kv.hsetIfExists("tabla", "r2", { id: "r2", n: 22 })).toBe(true);
  expect(await kv.hget("tabla", "r2")).toEqual({ id: "r2", n: 22 });
  expect(await kv.hsetIfExists("tabla", "fantasma", { id: "fantasma" })).toBe(false);
  expect(await kv.hget("tabla", "fantasma")).toBeNull();
  expect(await kv.hsetIfExists("tabla-que-no-existe", "r1", { id: "r1" })).toBe(false);
  expect(await kv.exists("tabla-que-no-existe")).toBe(false);
  await kv.hset("tabla", { r2: { id: "r2", n: 2 } });
  expect(await kv.hdel("tabla", "r1", "nada")).toBe(1);
  expect(Object.keys(await kv.hgetall("tabla")).sort()).toEqual(["r2", "r3"]);
  expect(await kv.hsetIfExists("tabla", "r1", { id: "r1", n: 1 })).toBe(false);

  // Contadores dentro de una tabla: atómicos y legibles como números.
  expect(await kv.hincrby("conteo", "a", 1)).toBe(1);
  await Promise.all(Array.from({ length: 5 }, () => kv.hincrby("conteo", "a", 2)));
  expect(await kv.hincrby("conteo", "b", -3)).toBe(-3);
  expect(await kv.hgetall("conteo")).toEqual({ a: 11, b: -3 });
  await expect(kv.hincrby("conteo", "a", 0.5)).rejects.toThrow();
  await kv.del("conteo");

  // Muchos campos de golpe (más de una tanda interna): todos o ninguno.
  const many = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`m${i}`, { id: `m${i}` }]));
  await kv.hset("muchos", many);
  expect(await kv.hlen("muchos")).toBe(120);

  // Conjuntos
  expect(await kv.sadd("indice", "a", "b")).toBe(2);
  expect(await kv.sadd("indice", "b", "c")).toBe(1);
  expect((await kv.smembers("indice")).sort()).toEqual(["a", "b", "c"]);
  expect(await kv.srem("indice", "a", "zzz")).toBe(1);
  expect((await kv.smembers("indice")).sort()).toEqual(["b", "c"]);
  expect(await kv.smembers("nada")).toEqual([]);

  // Grupo atómico
  await kv.atomic([
    { op: "set", key: "at:1", value: "uno" },
    { op: "hset", key: "tabla", field: "r9", value: { id: "r9" } },
    { op: "hdel", key: "tabla", field: "r2" },
    { op: "sadd", key: "indice", member: "z" },
    { op: "srem", key: "indice", member: "b" },
    { op: "del", key: "numero" },
    { op: "set", key: "at:2", value: "dos", ex: 60 },
    { op: "expire", key: "at:1", seconds: 60 },
    { op: "incrby", key: "at:bytes", by: 1200 },
    { op: "incrby", key: "at:bytes", by: -200 },
    { op: "hmset", key: "at:lote", entries: many },
  ]);
  expect(await kv.get("at:bytes")).toBe(1000);
  expect(await kv.hgetall("at:lote")).toEqual(many);
  await kv.del("at:lote");
  await kv.atomic([
    { op: "del", key: "at:bytes-foto" },
    { op: "incrby", key: "at:bytes", by: -1000 },
  ]);
  expect(await kv.get("at:bytes")).toBe(0);
  await kv.del("at:bytes");
  expect(await kv.get("at:1")).toBe("uno");
  expect(await kv.get("at:2")).toBe("dos");
  expect(await kv.get("numero")).toBeNull();
  expect(Object.keys(await kv.hgetall("tabla")).sort()).toEqual(["r3", "r9"]);
  expect((await kv.smembers("indice")).sort()).toEqual(["c", "z"]);

  // Valores grandes (una foto de ticket en base64 ronda los 300 KB)
  const big = "A".repeat(350_000);
  await kv.hset("fotos", { f1: big });
  expect(((await kv.hget<string>("fotos", "f1")) ?? "").length).toBe(350_000);

  // Búsqueda por patrón y borrado
  const found = (await kv.keys("at:*")).sort();
  expect(found).toEqual(["at:1", "at:2"]);
  expect(await kv.del("at:1", "at:2", "nada")).toBe(2);
  expect(await kv.keys("at:*")).toEqual([]);

  // Limpieza
  const rest = await kv.keys("*");
  if (rest.length) await kv.del(...rest);
  expect(await kv.keys("*")).toEqual([]);
}

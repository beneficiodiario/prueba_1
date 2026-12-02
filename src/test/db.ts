import { randomUUID } from "node:crypto";
import { kv, tables } from "@/lib/db";
import { resetMemoryKV } from "@/lib/kv";

/**
 * Deja vacía la base de datos en memoria del fichero de test.
 * Uso:  beforeAll(async () => { await setupTestDb(); });
 * (Se conserva el nombre de cuando la base era SQL; ya no hay tablas que crear.)
 */
export async function setupTestDb(): Promise<void> {
  resetMemoryKV();
}

/**
 * Crea un usuario de prueba (registro de cuenta de better-auth) y devuelve su id.
 * Los datos de la aplicación no necesitan que la cuenta exista, pero así las
 * pruebas de exportación y borrado encuentran un usuario real.
 */
export async function createTestUser(overrides: { name?: string; email?: string } = {}): Promise<string> {
  const id = `u_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const email = (overrides.email ?? `${id}@example.test`).toLowerCase();
  const now = new Date().toISOString();
  await kv.atomic([
    {
      op: "set",
      key: `ba:user:${id}`,
      value: { id, name: overrides.name ?? "Persona de prueba", email, emailVerified: true, image: null, createdAt: now, updatedAt: now },
    },
    { op: "sadd", key: "ba:user:ids", member: id },
    { op: "sadd", key: `ba:user:by:email:${email}`, member: id },
  ]);
  return id;
}

export { kv, tables };

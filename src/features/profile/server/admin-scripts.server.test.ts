import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FRAMES } from "../catalog";
// Módulo JavaScript de los scripts de administración (tsconfig admite JS).
import { parseArgs, readFrameCatalog } from "../../../../scripts/lib/kv-admin.mjs";

const source = (file: string) => readFileSync(path.resolve(process.cwd(), file), "utf8");

describe("scripts de administración (no se ejecutan: solo se comprueban)", () => {
  it("leen el catálogo real de marcos", () => {
    const frames = readFrameCatalog() as Map<string, { id: string; group: string }>;
    expect([...frames.keys()]).toEqual(FRAMES.map((f) => f.id));
    for (const f of FRAMES) expect(frames.get(f.id)?.group).toBe(f.group);
  });

  it("interpretan --dry-run y --prefix", () => {
    const parsed = parseArgs(["ana@example.test", "fundador", "--dry-run", "--prefix", "caudal"]);
    expect(parsed.positional).toEqual(["ana@example.test", "fundador"]);
    expect(parsed.flags.has("--dry-run")).toBe(true);
    expect(parsed.options.prefix).toBe("caudal");
  });

  it("grant-reward rechaza ids desconocidos y la tienda; moderar-perfil exige --ocultar o --restaurar", () => {
    const grant = source("scripts/grant-reward.mjs");
    expect(grant).toContain('if (!frame) fail(');
    expect(grant).toContain('const GRANTABLE_GROUPS = new Set(["regalo", "evento", "hito"]);');
    // Valida antes de conectar con la base de datos.
    expect(grant.indexOf("if (!frame) fail(")).toBeLessThan(grant.indexOf("connect(loadEnv()"));
    const moderate = source("scripts/moderar-perfil.mjs");
    // Exactamente una de las dos acciones, comprobado antes de conectar con la base de datos.
    expect(moderate).toContain('const hide = flags.has("--ocultar");');
    expect(moderate).toContain('const restore = flags.has("--restaurar");');
    expect(moderate).toContain("hide === restore");
    expect(moderate.indexOf("hide === restore")).toBeLessThan(moderate.indexOf("connect(loadEnv()"));
    // --ocultar deja la marca que la app respeta, borra nombre y foto en un solo bloque.
    expect(moderate).toMatch(/moderated: true,\s+isPublic: false,\s+displayName: null,\s+avatarVersion: null,\s+avatarBytes: 0/);
    expect(moderate).toContain("db.multi(commands)");
    // --restaurar quita la marca pero no lo hace público.
    expect(moderate).toContain("moderated: false");
    expect(moderate).not.toMatch(/isPublic: true/);
    for (const script of [grant, moderate]) {
      expect(script).toContain("dryRun");
      expect(script).toContain("withProfileLock");
      expect(script).not.toMatch(/console\.log\([^)]*token/i);
    }
  });
});

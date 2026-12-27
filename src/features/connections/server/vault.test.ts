import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectionsEnabled, openSecret, sealSecret } from "./vault";

const newKey = (id: string) => `${id}:${randomBytes(32).toString("base64")}`;
const owner = { userId: "persona-1", connectionId: "conexion-1" };
const secrets = { key: "clave-inventada", secret: "secreto-inventado" };

describe("cifrado de las claves", () => {
  const k1 = newKey("k1");
  beforeEach(() => vi.stubEnv("CONNECTIONS_KEY", k1));
  afterEach(() => vi.unstubAllEnvs());

  it("devuelve lo mismo que se guardó y no deja rastro del texto", () => {
    const sealed = sealSecret(secrets, owner);
    expect(sealed.startsWith("k1.")).toBe(true);
    expect(sealed).not.toContain("inventad");
    expect(openSecret(sealed, owner)).toEqual({ secrets, outdated: false });
    expect(sealSecret(secrets, owner)).not.toBe(sealed);
  });

  it("no se abre desde otra persona ni desde otra conexión", () => {
    const sealed = sealSecret(secrets, owner);
    expect(openSecret(sealed, { ...owner, userId: "persona-2" })).toBeNull();
    expect(openSecret(sealed, { ...owner, connectionId: "conexion-2" })).toBeNull();
  });

  it("no se abre si alguien toca cualquiera de sus partes", () => {
    const parts = sealSecret(secrets, owner).split(".");
    for (const index of [1, 2, 3]) {
      const bytes = Buffer.from(parts[index], "base64url");
      bytes[0] ^= 1;
      expect(openSecret(parts.with(index, bytes.toString("base64url")).join("."), owner)).toBeNull();
    }
    // Una etiqueta recortada no vale: se probaría a ciegas en pocos intentos.
    expect(openSecret(parts.with(2, Buffer.from(parts[2], "base64url").subarray(0, 4).toString("base64url")).join("."), owner)).toBeNull();
    for (const broken of ["", "k1", "k1..", "otra.a.b.c"]) expect(openSecret(broken, owner)).toBeNull();
  });

  it("cambiar la clave maestra: lo antiguo se abre mientras siga detrás", () => {
    const sealed = sealSecret(secrets, owner);
    const k2 = newKey("k2");
    vi.stubEnv("CONNECTIONS_KEY", `${k2}, ${k1}`);
    expect(openSecret(sealed, owner)).toEqual({ secrets, outdated: true });
    expect(sealSecret(secrets, owner).startsWith("k2.")).toBe(true);
    vi.stubEnv("CONNECTIONS_KEY", k2);
    expect(openSecret(sealed, owner)).toBeNull();
    // Otra clave con el mismo nombre no abre lo que cifró la primera.
    vi.stubEnv("CONNECTIONS_KEY", newKey("k1"));
    expect(openSecret(sealed, owner)).toBeNull();
  });

  it("sin variable, o mal escrita, no hay conexiones", () => {
    expect(connectionsEnabled()).toBe(true);
    for (const value of ["", "   ", "k1:corta", randomBytes(32).toString("base64"), `${k1},${newKey("k1")}`, `${k1},mal`]) {
      vi.stubEnv("CONNECTIONS_KEY", value);
      expect(connectionsEnabled(), value.slice(0, 3)).toBe(false);
      expect(() => sealSecret(secrets, owner)).toThrow();
    }
  });
});

import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kv } from "@/lib/db";
import { purgeUserData } from "@/server/purge";
import { createTestUser, setupTestDb } from "@/test/db";
import { SPONSORS, SPONSOR_START, type Sponsor, type SponsorTurn } from "./catalog";
import { SPONSOR_INTERVAL_SECONDS, claimSponsor } from "./server";

const HOUR = SPONSOR_INTERVAL_SECONDS * 1000;
const T0 = SPONSOR_START + 10 * 24 * HOUR;
const idOf = (turn: SponsorTurn | null) => (turn?.kind === "ad" ? turn.sponsor.id : null);
const sponsor = (id: string): Sponsor => ({ ...SPONSORS[0], id });

beforeEach(async () => {
  await setupTestDb();
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("turno del anuncio", () => {
  it("uno por persona y hora, y vuelve a tocar al pasar la hora", async () => {
    expect(await claimSponsor("a")).not.toBeNull();
    expect(await claimSponsor("a")).toBeNull();
    vi.setSystemTime(T0 + HOUR - 1000);
    expect(await claimSponsor("a")).toBeNull();
    vi.setSystemTime(T0 + HOUR + 1000);
    expect(await claimSponsor("a")).not.toBeNull();
  });

  it("cada persona lleva su cuenta y dos pestañas a la vez solo enseñan uno", async () => {
    const shown = await Promise.all([claimSponsor("a"), claimSponsor("a"), claimSponsor("a")]);
    expect(shown.filter(Boolean)).toHaveLength(1);
    expect(await claimSponsor("b")).not.toBeNull();
  });

  it("con varios anunciantes se turnan de hora en hora", async () => {
    const two = [sponsor("uno"), sponsor("dos")];
    const first = await claimSponsor("a", T0, two);
    const second = await claimSponsor("b", T0 + HOUR, two);
    expect(new Set([idOf(first), idOf(second)])).toEqual(new Set(["uno", "dos"]));
  });

  it("sin anunciantes, o apagada, no enseña nada ni gasta el turno", async () => {
    expect(await claimSponsor("a", T0, [])).toBeNull();
    vi.stubEnv("SPONSOR_SCREEN", "off");
    expect(await claimSponsor("a")).toBeNull();
    vi.unstubAllEnvs();
    expect(await claimSponsor("a")).not.toBeNull();
  });

  it("antes de la fecha de inicio: el aviso una sola vez, y los anuncios empiezan ese día", async () => {
    const before = SPONSOR_START - 5 * 24 * HOUR;
    vi.setSystemTime(before);
    expect(await claimSponsor("a")).toEqual({ kind: "notice" });
    vi.setSystemTime(before + 3 * 24 * HOUR);
    expect(await claimSponsor("a")).toBeNull();
    vi.setSystemTime(SPONSOR_START + 1000);
    expect(await claimSponsor("a")).toMatchObject({ kind: "ad" });
  });

  it("SPONSOR_SCREEN=now se salta la fecha", async () => {
    vi.stubEnv("SPONSOR_SCREEN", "now");
    vi.setSystemTime(SPONSOR_START - HOUR);
    expect(await claimSponsor("a")).toMatchObject({ kind: "ad" });
  });

  it("la marca se borra con la cuenta", async () => {
    const userId = await createTestUser();
    await claimSponsor(userId);
    await purgeUserData(userId);
    expect(await kv.keys(`u:${userId}:*`)).toEqual([]);
  });
});

describe("catálogo", () => {
  it.each(SPONSORS.map((s) => [s.id, s] as const))("%s: enlace https e imagen propia que existe", (_id, s) => {
    expect(new URL(s.url).protocol).toBe("https:");
    // Nunca del servidor del anunciante: la política de privacidad dice que no recibe nada.
    expect(s.image).toMatch(/^\/sponsors\//);
    expect(existsSync(path.join(process.cwd(), "public", s.image))).toBe(true);
  });
});

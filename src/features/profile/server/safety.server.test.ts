import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { saveAccount } from "@/features/accounts/service";
import { acceptInvite, createInvite, previewInvite } from "@/features/accounts/sharing";
import { buildExportJson } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { USER_KEY_NAMES } from "@/lib/db";
import { legal, site } from "@/lib/site";
import type { Mail } from "@/server/mailer";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb } from "@/test/db";
import { loadBlockState, loadSharedData } from "../public-data";
import { MAX_REPORT_DETAILS, type ReportInput } from "../report";
import type { Reporter } from "./reports";

const { sendMail } = vi.hoisted(() => ({
  sendMail: vi.fn<(mail: Mail) => Promise<{ delivered: boolean }>>(async () => ({ delivered: true })),
}));
vi.mock("@/server/mailer", async (original) => ({ ...(await original<typeof import("@/server/mailer")>()), isDemoOutboxEnabled: () => false, sendMail }));

const { MAX_BLOCKS, blockProfile, blockedBetween, listBlocks, unblockProfile } = await import("./blocks");
const { blockedByKey, blocksKey } = await import("./keys");
const { REPORTS_PER_DAY, REPORTS_PER_SENDER, reportAbuse } = await import("./reports");
const { updateProfile } = await import("./service");
const { getSharedNumbers } = await import("./shared-view");

let seq = 0;

/** Persona con perfil público que comparte una cuenta. */
async function person(): Promise<{ id: string; handle: string; bank: string }> {
  const id = await createTestUser();
  const handle = `segura-${++seq}`;
  const bank = (await saveAccount(id, null, { currency: "EUR", color: CHART_COLORS[0], name: "Banco", kind: "bank", balanceCents: 100_000, isDefault: true })).id;
  await updateProfile(id, { name: "Ana Pérez", email: "ana@example.test" }, { handle, isPublic: true });
  await updateProfile(id, { name: "Ana Pérez", email: "ana@example.test" }, { share: { accounts: { [bank]: true } } });
  return { id, handle, bank };
}

beforeAll(async () => {
  await setupTestDb();
});

describe("bloquear", () => {
  it("ninguna de las dos ve los números de la otra, y solo quien bloquea puede deshacerlo", async () => {
    const [ana, luis, eva] = [await person(), await person(), await person()];
    expect(await getSharedNumbers(ana.id, luis.handle)).not.toBeNull();
    expect(await getSharedNumbers(luis.id, ana.handle)).not.toBeNull();

    await blockProfile(ana.id, luis.handle);
    expect(await getSharedNumbers(ana.id, luis.handle)).toBeNull();
    expect(await getSharedNumbers(luis.id, ana.handle)).toBeNull();
    expect((await loadSharedData(ana.handle, luis.id)).numbers).toBeNull();
    // Quien no tiene nada que ver sigue igual.
    expect(await getSharedNumbers(eva.id, ana.handle)).not.toBeNull();

    const [block] = await listBlocks(ana.id);
    expect(block).toMatchObject({ handle: luis.handle, at: expect.any(Number) });
    expect(JSON.stringify(block)).not.toContain(luis.id);
    expect(await loadBlockState(luis.handle, ana.id)).toEqual({ key: block.key, blocksViewer: false });
    expect(await loadBlockState(ana.handle, luis.id)).toEqual({ key: null, blocksViewer: true });
    expect(await loadBlockState(ana.handle, null)).toEqual({ key: null, blocksViewer: false });
    // La persona bloqueada no lo tiene en su lista ni puede quitarlo con esa clave.
    expect(await listBlocks(luis.id)).toEqual([]);
    await unblockProfile(luis.id, block.key);
    expect(await blockedBetween(ana.id, luis.id)).toBe(true);

    await unblockProfile(ana.id, block.key);
    expect(await blockedBetween(ana.id, luis.id)).toBe(false);
    expect(await getSharedNumbers(luis.id, ana.handle)).not.toBeNull();
    expect(await kv.hkeys(blockedByKey(luis.id))).toEqual([]);
  });

  it("no deja unirse a la cuenta compartida, en ningún sentido, sin decir por qué", async () => {
    const [ana, luis] = [await person(), await person()];
    const fromAna = (await createInvite(ana.id, "Ana", ana.bank)).token;
    const fromLuis = (await createInvite(luis.id, "Luis", luis.bank)).token;
    await blockProfile(ana.id, luis.handle);

    const gone = await acceptInvite(luis.id, "no-existe", "Luis").catch((e: Error) => e.message);
    for (const [who, token] of [[luis.id, fromAna], [ana.id, fromLuis]] as const) {
      expect(await previewInvite(token, who)).toBeNull();
      await expect(acceptInvite(who, token, "X")).rejects.toMatchObject({ status: 404, message: gone });
    }

    await unblockProfile(ana.id, (await listBlocks(ana.id))[0].key);
    await expect(acceptInvite(luis.id, fromAna, "Luis")).resolves.toEqual(expect.any(String));
  });

  it("ni a uno mismo, ni a quien no tiene perfil público, ni sin límite", async () => {
    const [ana, luis] = [await person(), await person()];
    await expect(blockProfile(ana.id, ana.handle)).rejects.toMatchObject({ status: 400 });
    await expect(blockProfile(ana.id, "nadie-aqui")).rejects.toMatchObject({ status: 404 });
    await kv.atomic([
      { op: "hmset", key: blocksKey(ana.id), entries: Object.fromEntries(Array.from({ length: MAX_BLOCKS }, (_, i) => [`x${i}`, { handle: `x${i}`, at: i }])) },
    ]);
    await expect(blockProfile(ana.id, luis.handle)).rejects.toMatchObject({ status: 409 });
  });

  it("sale en la exportación y se borra con cualquiera de las dos cuentas", async () => {
    const [ana, luis, eva] = [await person(), await person(), await person()];
    await blockProfile(ana.id, luis.handle);
    await blockProfile(eva.id, ana.handle);
    for (const name of ["blocks", "blockedBy"]) expect(USER_KEY_NAMES).toContain(name);

    const json = buildExportJson(await collectUserData(ana.id), { generatedAt: new Date(), baseUrl: site.url, appName: site.name });
    expect(json.profile).toMatchObject({ blockedProfiles: [{ handle: luis.handle, blockedAt: expect.any(String) }] });
    // No se le dice quién le ha bloqueado.
    expect(JSON.stringify(json)).not.toContain(eva.handle);
    expect(JSON.stringify(json)).not.toContain(eva.id);

    await purgeUserData(ana.id);
    expect(await kv.hkeys(blockedByKey(luis.id))).toEqual([]);
    expect(await kv.hkeys(blocksKey(eva.id))).toEqual([]);
    expect(await listBlocks(eva.id)).toEqual([]);
  });
});

describe("denunciar", () => {
  const sent = () => sendMail.mock.calls.map(([mail]) => mail);
  const report = (handle: string, extra: Partial<ReportInput> = {}): ReportInput => ({ target: { kind: "profile", handle }, reason: "acoso", ...extra });
  const guest = (ip: string): Reporter => ({ user: null, ip });
  const member = (id: string): Reporter => ({ user: { id, email: "quien@example.test" }, ip: "x" });

  beforeEach(async () => {
    sendMail.mockClear();
    for (const key of await kv.keys("rl:report:*")) await kv.del(key);
  });

  it("llega al correo de contacto, con lo que hace falta para revisarla", async () => {
    const ana = await person();
    await reportAbuse(member("u1"), report(ana.handle, { details: "Me <b>insulta</b>" }));
    const [mail] = sent();
    expect(mail.to).toBe(legal.email);
    expect(mail.subject).toBe(`Denuncia del perfil @${ana.handle}`);
    for (const text of [`/u/${ana.handle}`, "Acoso, odio o amenazas", "Me <b>insulta</b>", "quien@example.test"]) expect(mail.text).toContain(text);
    expect(mail.html).toContain("Me &lt;b&gt;insulta&lt;/b&gt;");
    expect(mail.html).not.toContain("<b>insulta");
    expect(mail.text).not.toContain(ana.id);
  });

  it("vale sin cuenta y no guarda la denuncia", async () => {
    const ana = await person();
    const before = (await kv.keys("*")).filter((k) => !k.startsWith("rl:")).sort();
    await reportAbuse(guest("1"), report(ana.handle));
    expect(sent()[0].text).toContain("sin sesión iniciada");
    expect((await kv.keys("*")).filter((k) => !k.startsWith("rl:")).sort()).toEqual(before);
  });

  it("pide un motivo y, si es otro, detalles", async () => {
    const ana = await person();
    const from = guest("2");
    await expect(reportAbuse(from, report(ana.handle, { reason: "" as never }))).rejects.toMatchObject({ fieldErrors: { reason: "Elige un motivo." } });
    await expect(reportAbuse(from, report(ana.handle, { reason: "otro", details: "  " }))).rejects.toMatchObject({ fieldErrors: { details: expect.any(String) } });
    await expect(reportAbuse(from, report(ana.handle, { details: "x".repeat(MAX_REPORT_DETAILS + 1) }))).rejects.toMatchObject({ fieldErrors: { details: expect.any(String) } });
    await expect(reportAbuse(from, report("nadie-aqui"))).rejects.toMatchObject({ status: 404 });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("al llegar al tope, por persona o entre todas, da el correo de contacto", async () => {
    const ana = await person();
    const from = (n: number) => guest(`p${n}`);
    for (let i = 0; i < REPORTS_PER_SENDER; i++) await reportAbuse(from(0), report(ana.handle));
    // Insistir no gasta el cupo de los demás.
    for (let i = 0; i < REPORTS_PER_DAY; i++) {
      await expect(reportAbuse(from(0), report(ana.handle))).rejects.toMatchObject({ status: 429, message: expect.stringContaining(legal.email) });
    }
    for (let i = REPORTS_PER_SENDER; i < REPORTS_PER_DAY; i++) await reportAbuse(from(i), report(ana.handle));
    await expect(reportAbuse(from(99), report(ana.handle))).rejects.toMatchObject({ status: 429 });
    expect(sendMail).toHaveBeenCalledTimes(REPORTS_PER_DAY);
  });

  it("si el correo no sale, lo dice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ana = await person();
    sendMail.mockRejectedValueOnce(new Error("Brevo caído"));
    await expect(reportAbuse(guest("3"), report(ana.handle))).rejects.toMatchObject({ status: 503, message: expect.stringContaining(legal.email) });
    sendMail.mockResolvedValueOnce({ delivered: false });
    await expect(reportAbuse(guest("3"), report(ana.handle))).rejects.toMatchObject({ status: 503 });
  });

  it("en una cuenta compartida, solo quien está en ella, y diciendo quién ha sido", async () => {
    const [ana, luis, eva] = [await person(), await person(), await person()];
    const shareId = await acceptInvite(luis.id, (await createInvite(ana.id, "Ana", ana.bank)).token, "Luis");
    const about = (id: string, details = "Luis me insulta"): ReportInput => ({ target: { kind: "account", id }, reason: "acoso", details });

    await reportAbuse(member(ana.id), about(ana.bank));
    await reportAbuse(member(luis.id), about(shareId, "Ana me insulta"));
    for (const mail of sent()) {
      expect(mail.subject).toBe("Denuncia en una cuenta compartida");
      for (const text of ["«Banco»", ana.id, `Luis (${luis.id})`, "quien@example.test"]) expect(mail.text).toContain(text);
      expect(mail.text).not.toContain("1000");
    }

    // Ni quien no está en ella, ni sin sesión, ni en una cuenta que no se comparte.
    for (const [who, id] of [[member(eva.id), ana.bank], [member(eva.id), shareId], [guest("4"), ana.bank], [member(luis.id), luis.bank]] as const) {
      await expect(reportAbuse(who, about(id))).rejects.toMatchObject({ status: 404 });
    }
    await expect(reportAbuse(member(ana.id), about(ana.bank, " "))).rejects.toMatchObject({ fieldErrors: { details: expect.any(String) } });
    expect(sendMail).toHaveBeenCalledTimes(2);
  });
});

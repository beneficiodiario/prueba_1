import "server-only";
import { z } from "zod";
import { kv, tables } from "@/lib/db";
import type { PushDevice } from "@/lib/db/schema";
import type { Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { NEWS_BODY_MAX, NEWS_TARGETS, NEWS_TITLE_MAX, type NewsAudience } from "./catalog";
import { usersWithDevices } from "./devices";
import { forEachUser } from "./for-each-user";
import type { PushMessage } from "./messages";
import { notifyUser, sendToDevices } from "./send";

/** Avisos de los administradores: el mismo texto a todos los dispositivos, cada uno en su idioma. */

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1, { error: () => tr("Escribe este texto.", "Write this text.") })
    .max(max, { error: () => tr(`Como máximo ${max} caracteres.`, `${max} characters at most.`) });

const newsSchema = z.object({
  /** La pone la pantalla al empezar a escribir: el mismo aviso no sale dos veces aunque se pulse otra vez. */
  id: z.uuid(),
  titleEs: text(NEWS_TITLE_MAX),
  bodyEs: text(NEWS_BODY_MAX),
  titleEn: text(NEWS_TITLE_MAX),
  bodyEn: text(NEWS_BODY_MAX),
  target: z.enum(NEWS_TARGETS.map((t) => t.id)),
  audience: z.enum(["all", "web", "android"]),
});

export interface NewsReport {
  sent: number;
  failed: number;
  /** Personas a las que no dio tiempo a avisar o cuyos datos no se pudieron leer. */
  pending: number;
}

const inAudience = (audience: NewsAudience) => (device: PushDevice) => audience === "all" || device.channel === audience;

const testSchema = z.object({
  /** Uno de sus dispositivos, o null para todos. */
  deviceId: z.string().max(64).nullable(),
  title: z.string().trim().max(NEWS_TITLE_MAX, { error: () => tr(`Como máximo ${NEWS_TITLE_MAX} caracteres.`, `${NEWS_TITLE_MAX} characters at most.`) }),
  body: text(NEWS_BODY_MAX),
});

/** Aviso de prueba con el texto que quiera, solo a los dispositivos de quien lo pide. `total`: a cuántos se ha intentado. */
export async function sendAdminTest(adminId: string, input: unknown): Promise<{ sent: number; total: number }> {
  const { deviceId, title, body } = parseOrThrow(testSchema, input);
  const devices = (await tables.pushDevices.all(adminId)).filter((device) => deviceId === null || device.id === deviceId);
  if (devices.length === 0) {
    throw new ApiError(400, tr("Ese dispositivo ya no tiene los avisos activados.", "That device no longer has notifications turned on."));
  }
  const { sent } = await sendToDevices(adminId, devices, () => ({ title: title || "Velora", body, url: routes.app, tag: "test" }));
  return { sent, total: devices.length };
}

/** Cuántos dispositivos hay de cada clase, para saber a cuántos llega antes de enviar. */
export async function countDevices(): Promise<{ web: number; android: number }> {
  const counts = { web: 0, android: 0 };
  await forEachUser(await usersWithDevices(), 60_000, async (userId) => {
    for (const device of await tables.pushDevices.all(userId)) counts[device.channel]++;
  });
  return counts;
}

export async function sendNews(adminId: string, input: unknown, mode: "test" | "send"): Promise<NewsReport> {
  const news = parseOrThrow(newsSchema, input);
  const url = NEWS_TARGETS.find((t) => t.id === news.target)!.url;
  const messageFor = (lang: Lang): PushMessage => ({
    ...(lang === "en" ? { title: news.titleEn, body: news.bodyEn } : { title: news.titleEs, body: news.bodyEs }),
    url,
    tag: `news:${news.id.slice(0, 8)}`,
  });

  if (mode === "test") {
    const devices = await tables.pushDevices.all(adminId);
    if (devices.length === 0) throw new ApiError(400, tr("Activa antes los avisos en algún dispositivo tuyo.", "Turn on notifications on one of your devices first."));
    return { ...(await sendToDevices(adminId, devices, messageFor)), pending: 0 };
  }

  // Antes de darlo por enviado: si esta lectura falla, se tiene que poder repetir.
  const users = await usersWithDevices();
  if (!(await kv.set(`push:news:${news.id}`, Date.now(), { nx: true, ex: 7 * 24 * 60 * 60 }))) {
    throw new ApiError(409, tr("Este aviso ya se ha enviado.", "This notification has already been sent."));
  }
  const totals = { sent: 0, failed: 0 };
  const { pending } = await forEachUser(users, 240_000, async (userId) => {
    const { sent, failed } = await notifyUser(userId, messageFor, inAudience(news.audience));
    totals.sent += sent;
    totals.failed += failed;
  });
  console.info("[avisos] novedades", JSON.stringify({ ...totals, pending, audience: news.audience }));
  return { ...totals, pending };
}

import "server-only";
import { z } from "zod";
import { legal } from "@/lib/site";
import type { PushChannels } from "./catalog";

/**
 * Claves de los dos canales. Sin ellas los avisos no existen: ni se ofrecen en Ajustes ni se envía
 * nada. Cómo conseguirlas: docs/notificaciones.md.
 */

export interface VapidKeys {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export function vapidKeys(env: Record<string, string | undefined> = process.env): VapidKeys | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  // 65 y 32 bytes en base64url: con otra cosa el navegador rechazaría la suscripción.
  if (!/^[\w-]{87}$/.test(publicKey) || !/^[\w-]{43}$/.test(privateKey)) return null;
  return { subject: `mailto:${legal.email}`, publicKey, privateKey };
}

const serviceAccountSchema = z.object({ project_id: z.string().min(1), client_email: z.email(), private_key: z.string().includes("PRIVATE KEY") });
export type ServiceAccount = z.infer<typeof serviceAccountSchema>;

/** Cuenta de servicio de Firebase: el JSON que descarga la consola, tal cual o en base64. */
export function firebaseAccount(env: Record<string, string | undefined> = process.env): ServiceAccount | null {
  const raw = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    return serviceAccountSchema.parse(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")));
  } catch {
    console.error("[avisos] FIREBASE_SERVICE_ACCOUNT no es una cuenta de servicio válida");
    return null;
  }
}

export const pushChannels = (): PushChannels => ({ web: vapidKeys()?.publicKey ?? null, android: firebaseAccount() !== null });

export function pushEnabled(): boolean {
  const { web, android } = pushChannels();
  return web !== null || android;
}

/** Quién puede mandar avisos a todo el mundo: correos verificados de PUSH_ADMIN_EMAILS. */
export function isPushAdmin(user: { email: string; emailVerified: boolean }): boolean {
  const admins = (process.env.PUSH_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return user.emailVerified && admins.includes(user.email.toLowerCase());
}

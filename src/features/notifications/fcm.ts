import "server-only";
import { createSign } from "node:crypto";
import type { AndroidPushDevice } from "@/lib/db/schema";
import type { ServiceAccount } from "./config";
import { DEFAULT_TTL, type PushMessage } from "./messages";
import type { Delivery } from "./send";

/**
 * Envío a la app de Android con la API HTTP v1 de Firebase Cloud Messaging.
 * https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
/** Igual que en AndroidManifest.xml y en `push-client.ts`. */
export const ANDROID_CHANNEL = "avisos";
const TIMEOUT_MS = 10_000;

let cached: { email: string; token: string; expiresAt: number } | null = null;

const segment = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.email === account.client_email && cached.expiresAt > now + 60) return cached.token;
  const unsigned = `${segment({ alg: "RS256", typ: "JWT" })}.${segment({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const assertion = `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url")}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Google no acepta la cuenta de servicio (HTTP ${response.status})`);
  const { access_token: token, expires_in: seconds } = (await response.json()) as { access_token: string; expires_in: number };
  cached = { email: account.client_email, token, expiresAt: now + seconds };
  return token;
}

export async function sendAndroid(device: AndroidPushDevice, message: PushMessage, account: ServiceAccount): Promise<Delivery> {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(account)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token: device.token,
        notification: { title: message.title, body: message.body },
        data: { url: message.url },
        android: { ttl: `${message.ttl ?? DEFAULT_TTL}s`, notification: { channel_id: ANDROID_CHANNEL, tag: message.tag } },
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.ok) return "sent";
  const body = (await response.json().catch(() => null)) as { error?: { status?: string; details?: { errorCode?: string }[] } } | null;
  const codes = [body?.error?.status, ...(body?.error?.details ?? []).map((d) => d.errorCode)];
  // La app se desinstaló o el token caducó. Un 404 sin ese código es un proyecto mal puesto: no se borra nada.
  if (codes.includes("UNREGISTERED")) return "gone";
  throw new Error(`FCM respondió HTTP ${response.status} (${codes.filter(Boolean).join(", ") || "sin detalle"})`);
}

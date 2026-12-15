import "server-only";
import { headers } from "next/headers";
import { currentLang } from "@/server/i18n";
import { auth } from "@/lib/auth";
import { getSignInMethods } from "@/features/auth/server";
import { getSession } from "@/server/session";
import { parseUserAgent, type DeviceKind } from "./user-agent";

/** Cómo puede entrar la persona en su cuenta. */
export type SignInMethod = "code" | "password" | "google" | "x";

export interface SessionSummary {
  id: string;
  label: string;
  kind: DeviceKind;
  /** Marca temporal (ms) de la última actividad. */
  lastActiveAt: number;
  createdAt: number;
  current: boolean;
}

export interface SecurityOverview {
  methods: SignInMethod[];
  /** La cuenta tiene contraseña (cuenta "credential" de better-auth). */
  hasPassword: boolean;
  /**
   * La sesión actual es reciente (better-auth: `freshAge`, 24 h por defecto). Sin contraseña,
   * solo una sesión reciente puede eliminar la cuenta.
   */
  sessionFresh: boolean;
  /** Se puede entrar (y volver a confirmar la identidad) con un código por correo. */
  codeLogin: boolean;
  /** Modo demo del código (sin correo real). */
  demo: boolean;
  sessions: SessionSummary[];
}

/** better-auth 1.7 considera "reciente" una sesión de menos de un día (`session.freshAge` por defecto). */
export const SESSION_FRESH_AGE_MS = 24 * 60 * 60 * 1000;
/** Margen para no ofrecer el borrado directo a una sesión a punto de dejar de ser reciente. */
const FRESH_MARGIN_MS = 5 * 60 * 1000;

const PROVIDER_TO_METHOD: Record<string, SignInMethod> = { credential: "password", google: "google", twitter: "x" };

const toMs = (value: Date | string | number | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

/** ¿Es reciente una sesión creada en `createdAtMs`? (función pura, para tests). */
export function isSessionFresh(createdAtMs: number, now = Date.now()): boolean {
  return createdAtMs > 0 && now - createdAtMs < SESSION_FRESH_AGE_MS - FRESH_MARGIN_MS;
}

/**
 * Métodos de acceso y sesiones activas del usuario (sin tokens ni hashes).
 *
 * - Métodos: `auth.api.listUserAccounts` (cuentas vinculadas; nunca devuelve la contraseña).
 * - Sesiones: el adaptador interno de better-auth. El endpoint `auth.api.listSessions` exige una
 *   sesión de menos de 24 h (`freshSessionMiddleware`) y rompería Ajustes a quien entró ayer.
 */
export async function getSecurityOverview(userId: string): Promise<SecurityOverview> {
  const requestHeaders = await headers();
  const [accounts, sessions, current, context] = await Promise.all([
    auth.api.listUserAccounts({ headers: requestHeaders }),
    auth.$context.then((ctx) => ctx.internalAdapter.listSessions(userId, { onlyActiveSessions: true })),
    getSession(),
    Promise.resolve(getSignInMethods()),
  ]);

  const currentId = current?.session.id ?? null;
  const now = Date.now();
  const linked = new Set<SignInMethod>();
  for (const account of accounts) {
    const method = PROVIDER_TO_METHOD[account.providerId];
    if (method) linked.add(method);
  }
  if (context.code) linked.add("code");

  const summaries = sessions
    .filter((s) => s.userId === userId && toMs(s.expiresAt) > now)
    .map((s): SessionSummary => {
      const device = parseUserAgent(s.userAgent ?? null, currentLang());
      return {
        id: s.id,
        label: device.label,
        kind: device.kind,
        lastActiveAt: toMs(s.updatedAt) || toMs(s.createdAt),
        createdAt: toMs(s.createdAt),
        current: s.id === currentId,
      };
    })
    // La sesión actual primero; después, la actividad más reciente.
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActiveAt - a.lastActiveAt)
    .slice(0, 50);

  return {
    methods: (["code", "password", "google", "x"] as const).filter((m) => linked.has(m)),
    hasPassword: linked.has("password"),
    sessionFresh: current ? isSessionFresh(toMs(current.session.createdAt), now) : false,
    codeLogin: context.code,
    demo: context.demo,
    sessions: summaries,
  };
}

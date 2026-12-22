import "server-only";
import { cache } from "react";
import { stripeConfigured } from "@/features/links/stripe";
import { PLAN_KEY, kv, userKey } from "@/lib/db";
import type { PlanRecord } from "@/lib/db/schema";
import { todayISO, type ISODate } from "@/lib/dates";
import { PLAN_LIMITS, paidUntil, type PlanId, type PlanLimits } from "./rules";

/**
 * Quién tiene qué plan. Hay dos fases:
 *  - abierta (por defecto): nadie paga y no hay límites. Las herramientas de Investor solo las ven los
 *    correos de PLANS_PREVIEW_EMAILS; el resto ve los planes difuminados.
 *  - a la venta (PLANS_PAYMENTS=on y las claves de Stripe): se puede comprar Investor y se aplican los
 *    límites de cada plan. Vender y limitar van juntos: no tendría sentido limitar sin poder ampliar.
 */
export function plansOnSale(): boolean {
  return process.env.PLANS_PAYMENTS?.trim() === "on" && stripeConfigured();
}

/** Correos que ya usan Investor sin pagarlo. */
export function previewEmails(): string[] {
  return (process.env.PLANS_PREVIEW_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export interface PlanAccess {
  plan: PlanId;
  /** Por qué lo tiene: gratis, pagado o por estar entre quienes lo prueban. */
  source: "free" | "paid" | "preview";
  /** Último día pagado, si paga. */
  until: ISODate | null;
  /** Ejercicios con el informe de la renta comprado. */
  taxYears: number[];
}

const planKey = (userId: string) => userKey(userId, PLAN_KEY);

export async function readPlanRecord(userId: string): Promise<PlanRecord> {
  return (await kv.get<PlanRecord>(planKey(userId))) ?? { payments: [], taxReports: [] };
}

export const writePlanRecord = (userId: string, record: PlanRecord) => kv.set(planKey(userId), record);

interface PlanUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

/** El correo tiene que estar verificado: si no, bastaría con registrarse con uno ajeno de la lista. */
const isPreviewUser = (user: Pick<PlanUser, "email" | "emailVerified">) =>
  user.emailVerified && previewEmails().includes(user.email.toLowerCase());

export function accessFrom(record: PlanRecord, preview: boolean, today: ISODate = todayISO()): PlanAccess {
  const until = paidUntil(record.payments);
  const paid = until !== null && until >= today;
  const taxYears = record.taxReports.map((r) => r.year);
  if (paid) return { plan: "investor", source: "paid", until, taxYears };
  return preview ? { plan: "investor", source: "preview", until: null, taxYears } : { plan: "free", source: "free", until: null, taxYears };
}

/** Memorizado por valores: cada lectura de la sesión da un objeto nuevo. */
const readAccess = cache(async (id: string, email: string, emailVerified: boolean) =>
  accessFrom(await readPlanRecord(id), isPreviewUser({ email, emailVerified })),
);

/** Plan de quien tiene la sesión abierta (una orden a Redis por petición). */
export const getPlanAccess = (user: PlanUser): Promise<PlanAccess> => readAccess(user.id, user.email, user.emailVerified);

/** Cuentas de better-auth. Import diferido: `auth` carga la baja de la cuenta, que carga los servicios que usan los planes. */
export async function authUsers() {
  const { auth } = await import("@/lib/auth");
  return (await auth.$context).internalAdapter;
}

/** Igual, cuando solo se conoce su id (servicios y tareas). */
export async function getPlanAccessById(userId: string): Promise<PlanAccess> {
  const [record, user] = await Promise.all([
    readPlanRecord(userId),
    previewEmails().length > 0 ? authUsers().then((users) => users.findUserById(userId)) : null,
  ]);
  return accessFrom(record, user ? isPreviewUser(user) : false);
}

/** Límites de una persona, o null mientras los planes no estén a la venta (sin gastar órdenes). */
export async function limitsFor(userId: string): Promise<{ plan: PlanId; limits: PlanLimits } | null> {
  if (!plansOnSale()) return null;
  const { plan } = await getPlanAccessById(userId);
  return { plan, limits: PLAN_LIMITS[plan] };
}

/** Cuentas que pueden usar Investor ahora mismo sin haberlo pagado (para las tareas diarias). */
export async function previewUserIds(): Promise<string[]> {
  const emails = previewEmails();
  if (emails.length === 0) return [];
  const users = await authUsers();
  const found = await Promise.all(emails.map((email) => users.findUserByEmail(email)));
  return found.flatMap((f) => (f && f.user.emailVerified ? [f.user.id] : []));
}

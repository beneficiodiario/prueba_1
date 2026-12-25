import "server-only";
import { z } from "zod";
import { peopleInAccount } from "@/features/accounts/sharing";
import { legal, site } from "@/lib/site";
import { ApiError, describeError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { actionContent, mailHtml, mailSignatureText, noticeContent } from "@/server/mail-template";
import { isDemoOutboxEnabled, sendMail } from "@/server/mailer";
import { rateLimit } from "@/server/rate-limit";
import { MAX_REPORT_DETAILS, REPORT_REASON_IDS, needsDetails, reasonText, type ReportInput, type ReportTarget } from "../report";
import { profileUrl } from "../ui-logic";
import { getPublicProfile } from "./service";

/**
 * Denuncias al día entre todo el mundo. Van al buzón de contacto, que también recibe códigos de
 * acceso y tiene un tope de correos por destinatario (`MAIL_RECIPIENT_LIMITS`): sin este tope,
 * alguien podría agotarlo a base de denuncias. Quien llegue tarde ve la dirección a la que escribir.
 */
export const REPORTS_PER_DAY = 8;

/** Denuncias al día de una misma persona (o conexión, si no ha entrado en su cuenta). */
export const REPORTS_PER_SENDER = 3;

const DAY_MS = 24 * 60 * 60_000;

export interface Reporter {
  /** null si no ha entrado en su cuenta: solo puede denunciar perfiles y no se le puede contestar. */
  user: { id: string; email: string } | null;
  /** Su conexión. Solo para contar a quien no tiene sesión: no va en el correo. */
  ip: string;
}

const schema = z
  .object({
    target: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("profile"), handle: z.string().max(100) }),
      z.object({ kind: z.literal("account"), id: z.string().max(64) }),
    ]),
    reason: z.enum(REPORT_REASON_IDS, { error: () => tr("Elige un motivo.", "Choose a reason.") }),
    details: z
      .string()
      .trim()
      .max(MAX_REPORT_DETAILS, { error: () => tr(`Máximo ${MAX_REPORT_DETAILS} caracteres.`, `No more than ${MAX_REPORT_DETAILS} characters.`) })
      .default(""),
  })
  .refine((v) => v.details.length > 0 || !needsDetails(v.target.kind, v.reason), {
    path: ["details"],
    error: () => tr("Cuéntanos qué pasa.", "Tell us what’s wrong."),
  });

const writeToUs = () =>
  tr(`Ahora mismo no podemos recoger tu denuncia aquí. Escríbenos a ${legal.email}.`, `We can’t take your report here right now. Email us at ${legal.email}.`);

interface Subject {
  /** Qué se denuncia, para el asunto. */
  what: string;
  /** Lo que necesita quien modera para encontrarlo. */
  find: string;
  url: string | null;
}

/** Comprueba que lo denunciado existe y que quien denuncia puede verlo. */
async function findSubject(reporter: Reporter, target: ReportTarget): Promise<Subject> {
  if (target.kind === "profile") {
    const profile = await getPublicProfile(target.handle);
    if (!profile) throw new ApiError(404, tr("Ese perfil ya no es público.", "That profile is no longer public."));
    return {
      what: `Denuncia del perfil @${profile.handle}`,
      find: `Nombre: «${profile.displayName}». Para retirar el perfil: node scripts/moderar-perfil.mjs ${profile.handle} --ocultar`,
      url: profileUrl(site.url, profile.handle),
    };
  }
  const people = reporter.user && (await peopleInAccount(reporter.user.id, target.id));
  if (!people) throw new ApiError(404, tr("Ya no compartes esa cuenta.", "You no longer share that account."));
  return {
    what: "Denuncia en una cuenta compartida",
    find: `Cuenta: «${people.accountName}». Titular: ${people.ownerId}. Con acceso: ${people.members.map((m) => `${m.name} (${m.userId})`).join(", ")}.`,
    url: null,
  };
}

/** Manda la denuncia al buzón de contacto. No se guarda en la base de datos. */
export async function reportAbuse(reporter: Reporter, input: ReportInput): Promise<void> {
  const { target, reason, details } = parseOrThrow(schema, input);
  const subject = await findSubject(reporter, target);
  // Primero la persona: quien ya ha agotado las suyas no gasta las de los demás.
  const own = await rateLimit(`report:${reporter.user?.id ?? `ip:${reporter.ip}`}`, { limit: REPORTS_PER_SENDER, windowMs: DAY_MS });
  if (!own.ok || !(await rateLimit("report:day", { limit: REPORTS_PER_DAY, windowMs: DAY_MS })).ok) throw new ApiError(429, writeToUs());

  // Lo lee quien modera, así que va en español.
  const intro = `${subject.what}. Motivo: ${reasonText(reason, "es")}.${details ? ` Detalles: ${details}` : ""}`;
  const note = `${reporter.user ? `La envía ${reporter.user.email}.` : "La envía alguien sin sesión iniciada."} ${subject.find}`;
  try {
    const { delivered } = await sendMail({
      to: legal.email,
      subject: subject.what,
      text: [intro, "", ...(subject.url ? [subject.url, ""] : []), note, "", mailSignatureText()].join("\n"),
      html: mailHtml(intro, subject.url ? actionContent(intro, "Ver el perfil", subject.url, note) : noticeContent(intro, note)),
    });
    if (!delivered && !isDemoOutboxEnabled()) throw new Error("sin correo configurado");
  } catch (error) {
    console.error("[denuncias] No ha salido una denuncia:", describeError(error));
    throw new ApiError(503, writeToUs());
  }
}

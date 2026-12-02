import type { OutboxEntry } from "@/server/mailer";

/**
 * Código de acceso de 6 cifras de un correo guardado en el buzón de demostración.
 * Primero se mira el asunto ("123456 es tu código de …"), después el cuerpo.
 * null si el último correo no es un código de acceso (p. ej. un enlace para restablecer la contraseña).
 */
export function extractAccessCode(entry: Pick<OutboxEntry, "subject" | "text"> | null): string | null {
  if (!entry) return null;
  const fromSubject = /^(\d{6})\b/.exec(entry.subject.trim());
  if (fromSubject) return fromSubject[1];
  const fromText = /(?<!\d)(\d{6})(?!\d)/.exec(entry.text);
  return fromText ? fromText[1] : null;
}

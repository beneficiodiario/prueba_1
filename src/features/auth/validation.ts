import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password";

/** Validación local (antes de llamar al servidor) con mensajes en español. */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(value: string): string | undefined {
  const email = value.trim();
  if (!email) return "Escribe tu correo electrónico.";
  if (email.length > 254 || !EMAIL.test(email)) return "Escribe un correo electrónico válido, por ejemplo nombre@correo.com.";
  return undefined;
}

export function validateNewPassword(value: string): string | undefined {
  if (!value) return "Elige una contraseña.";
  const length = [...value].length;
  if (length < MIN_PASSWORD_LENGTH) return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (length > MAX_PASSWORD_LENGTH) return `La contraseña es demasiado larga: usa como máximo ${MAX_PASSWORD_LENGTH} caracteres.`;
  return undefined;
}

export function validateName(value: string): string | undefined {
  const name = value.trim();
  if (!name) return "Escribe tu nombre.";
  if (name.length > 80) return "El nombre es demasiado largo: máximo 80 caracteres.";
  return undefined;
}

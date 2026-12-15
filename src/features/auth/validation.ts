import { DEFAULT_LANG, translator, type Lang } from "@/lib/i18n";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password";

/** Validación local (antes de llamar al servidor). */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(value: string, lang: Lang = DEFAULT_LANG): string | undefined {
  const t = translator(lang);
  const email = value.trim();
  if (!email) return t("Escribe tu correo electrónico.", "Enter your email address.");
  if (email.length > 254 || !EMAIL.test(email)) return t("Escribe un correo electrónico válido, por ejemplo nombre@correo.com.", "Enter a valid email address, for example name@email.com.");
  return undefined;
}

export function validateNewPassword(value: string, lang: Lang = DEFAULT_LANG): string | undefined {
  const t = translator(lang);
  if (!value) return t("Elige una contraseña.", "Choose a password.");
  const length = [...value].length;
  if (length < MIN_PASSWORD_LENGTH) return t(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`, `Your password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  if (length > MAX_PASSWORD_LENGTH) return t(`La contraseña es demasiado larga: usa como máximo ${MAX_PASSWORD_LENGTH} caracteres.`, `Your password is too long: use ${MAX_PASSWORD_LENGTH} characters at most.`);
  return undefined;
}

export function validateName(value: string, lang: Lang = DEFAULT_LANG): string | undefined {
  const t = translator(lang);
  const name = value.trim();
  if (!name) return t("Escribe tu nombre.", "Enter your name.");
  if (name.length > 80) return t("El nombre es demasiado largo: máximo 80 caracteres.", "That name is too long: 80 characters at most.");
  return undefined;
}

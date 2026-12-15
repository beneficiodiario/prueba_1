import { DEFAULT_LANG, translator, type Lang } from "@/lib/i18n";

/**
 * Ayuda en vivo sobre la fortaleza de una contraseña.
 * Única regla obligatoria: al menos 8 caracteres (igual que el servidor).
 * Lo demás son consejos, no requisitos de composición.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export type StrengthScore = 0 | 1 | 2 | 3 | 4;

export interface PasswordHint {
  id: "length" | "longer" | "mix";
  label: string;
  met: boolean;
  /** Solo `length` es obligatorio. */
  required: boolean;
}

export interface PasswordStrength {
  score: StrengthScore;
  label: string;
  /** Cumple los requisitos mínimos (8–128 caracteres). */
  valid: boolean;
  hints: PasswordHint[];
  /** Aviso adicional (p. ej. contraseña muy común). */
  warning: string | null;
}

const LABELS: Record<StrengthScore, Record<Lang, string>> = {
  0: { es: "Demasiado corta", en: "Too short" },
  1: { es: "Débil", en: "Weak" },
  2: { es: "Aceptable", en: "Fair" },
  3: { es: "Buena", en: "Good" },
  4: { es: "Muy buena", en: "Very good" },
};

/** Contraseñas muy frecuentes (de 8+ caracteres) que se adivinan en segundos. */
const COMMON = new Set([
  "12345678", "123456789", "1234567890", "password", "password1", "password123", "qwertyui",
  "qwerty123", "qwertyuiop", "11111111", "00000000", "iloveyou", "contraseña", "contrasena",
  "123456789a", "abcd1234", "1q2w3e4r", "asdfghjk", "superman", "football", "baseball",
  "princesa", "estrella", "barcelona", "realmadrid", "tequiero", "caudal123", "controldiario", "beneficiodiario", "sunshine",
]);

/** Número de tipos de carácter distintos: minúsculas, mayúsculas, dígitos, otros. */
export function characterClasses(password: string): number {
  let n = 0;
  if (/\p{Ll}/u.test(password)) n += 1;
  if (/\p{Lu}/u.test(password)) n += 1;
  if (/\p{Nd}/u.test(password)) n += 1;
  if (/[^\p{L}\p{Nd}]/u.test(password)) n += 1;
  return n;
}

function isTrivial(password: string): boolean {
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return true;
  if (/^(.)\1+$/u.test(password)) return true;
  // Secuencias ascendentes/descendentes simples (abcdefgh, 98765432).
  const codes = [...lower].map((c) => c.codePointAt(0) ?? 0);
  if (codes.length >= MIN_PASSWORD_LENGTH) {
    const up = codes.every((c, i) => i === 0 || c === codes[i - 1] + 1);
    const down = codes.every((c, i) => i === 0 || c === codes[i - 1] - 1);
    if (up || down) return true;
  }
  return false;
}

export function passwordStrength(password: string, lang: Lang = DEFAULT_LANG): PasswordStrength {
  const t = translator(lang);
  const length = [...password].length;
  const classes = characterClasses(password);
  const longEnough = length >= MIN_PASSWORD_LENGTH;
  const tooLong = length > MAX_PASSWORD_LENGTH;
  const trivial = longEnough && isTrivial(password);

  let score: StrengthScore = 0;
  if (longEnough) {
    let s = 1;
    if (length >= 12) s += 1;
    if (length >= 16) s += 1;
    if (classes >= 3 || (classes >= 2 && length >= 10)) s += 1;
    score = (trivial ? 1 : Math.min(4, s)) as StrengthScore;
  }

  return {
    score,
    label: LABELS[score][lang],
    valid: longEnough && !tooLong,
    warning: tooLong
      ? t(`Usa como máximo ${MAX_PASSWORD_LENGTH} caracteres.`, `Use ${MAX_PASSWORD_LENGTH} characters at most.`)
      : trivial
        ? t("Es una contraseña muy común o predecible: elige otra.", "That password is very common or predictable: choose another.")
        : null,
    hints: [
      { id: "length", label: t(`Al menos ${MIN_PASSWORD_LENGTH} caracteres`, `At least ${MIN_PASSWORD_LENGTH} characters`), met: longEnough, required: true },
      { id: "longer", label: t("12 o más es mejor (una frase sirve)", "12 or more is better (a phrase works)"), met: length >= 12, required: false },
      { id: "mix", label: t("Mezcla letras, números o símbolos", "Mix letters, numbers or symbols"), met: classes >= 2, required: false },
    ],
  };
}

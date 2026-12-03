/**
 * Lógica pura de la interfaz del perfil (sin React ni DOM): validaciones en vivo, textos que
 * dependen de datos y enlaces. Se prueba en `ui-logic.test.ts`.
 */
import { MILESTONES, type Frame, type FrameState } from "./catalog";
import {
  HANDLE_RE,
  MAX_DISPLAY_NAME,
  REFERRAL_CODE_RE,
  REFERRAL_PARAM,
  isReservedHandle,
  type MilestoneProgress,
  type ProfileUpdateInput,
} from "./types";

/* ───────────── Dirección pública (handle) ───────────── */

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;

/** Lo que escribe la persona → candidato: sin espacios en los extremos, sin "@" inicial y en minúsculas. */
export function normalizeHandleInput(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

/** Error de formato de una dirección ya normalizada; null si es válida o está vacía. */
export function handleError(value: string): string | null {
  if (value === "") return null;
  if (/[^a-z0-9._-]/.test(value)) {
    return "Usa solo letras sin tilde (a-z), números, punto, guion o guion bajo. Sin espacios.";
  }
  if (value.length < HANDLE_MIN) return `Mínimo ${HANDLE_MIN} caracteres.`;
  if (value.length > HANDLE_MAX) return `Máximo ${HANDLE_MAX} caracteres.`;
  if (!/^[a-z0-9]/.test(value) || !/[a-z0-9]$/.test(value)) {
    return "Tiene que empezar y terminar por una letra o un número.";
  }
  if (!HANDLE_RE.test(value)) return "Esa dirección no tiene un formato válido.";
  if (isReservedHandle(value)) return "Esa dirección está reservada. Prueba con otra.";
  return null;
}

/* ───────────── Nombre público ───────────── */

export function displayNameError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "Escribe el nombre que verán los demás.";
  if (value.length > MAX_DISPLAY_NAME) return `Máximo ${MAX_DISPLAY_NAME} caracteres.`;
  return null;
}

/**
 * Lo que manda el formulario al guardar: solo lo que la persona ha cambiado. El nombre no se
 * envía si no lo ha tocado (así no se fija como "elegido" el nombre de la cuenta que se enseña
 * por defecto). `handle` ya normalizada.
 */
export function profileFormChanges(
  nameDraft: string,
  savedName: string,
  handle: string,
  savedHandle: string | null,
): ProfileUpdateInput {
  const input: ProfileUpdateInput = {};
  const name = nameDraft.trim();
  if (name !== savedName) input.displayName = name;
  if (handle !== (savedHandle ?? "")) input.handle = handle || null;
  return input;
}

/** Iniciales (1-2 letras) para el avatar sin foto. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return (
    letters
      .map((w) => Array.from(w)[0]?.toLocaleUpperCase("es-ES") ?? "")
      .join("")
      .slice(0, 2) || "?"
  );
}

/* ───────────── Foto ───────────── */

/** Lado máximo de la foto que se sube (el servidor la deja en 256×256). */
export const UPLOAD_SIDE = 512;

/** Recorte cuadrado centrado y tamaño final (sin ampliar fotos pequeñas). */
export function squareCrop(width: number, height: number, max: number = UPLOAD_SIDE) {
  const side = Math.max(1, Math.floor(Math.min(width, height)));
  return {
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
    side,
    target: Math.min(side, max),
  };
}

/** Comprobación previa al recorte: devuelve el error para mostrar o null. */
export function photoFileError(file: { type: string; size: number }): string | null {
  if (file.type && !file.type.startsWith("image/")) return "Ese archivo no es una imagen. Elige una foto JPG, PNG o WebP.";
  // Antes de reducirla en el navegador se admiten fotos grandes de móvil.
  if (file.size > 25 * 1024 * 1024) return "La foto es demasiado grande (más de 25 MB). Prueba con otra.";
  if (file.size === 0) return "El archivo está vacío.";
  return null;
}

/* ───────────── Fechas ───────────── */

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

/** "12-01" → "1 de diciembre". */
export function formatMonthDay(md: string): string {
  const [m, d] = md.split("-").map(Number);
  const month = MONTHS[(m ?? 1) - 1] ?? "";
  return `${d} de ${month}`;
}

/** "2026-12" → "diciembre de 2026". Si no se entiende, devuelve el texto tal cual. */
export function formatYearMonth(ym: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(ym);
  if (!match) return ym;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} de ${match[1]}` : ym;
}

/* ───────────── Marcos ───────────── */

export function frameStatusLabel(state: FrameState, inUse: boolean): string {
  if (inUse) return "En uso";
  switch (state) {
    case "disponible":
      return "Disponible";
    case "reclamable":
      return "¡Consíguelo ya!";
    case "proximamente":
      return "Próximamente";
    default:
      return "Bloqueado";
  }
}

/** Cómo se consigue un marco, en una frase. */
export function frameHowTo(frame: Frame, state: FrameState, progress: readonly MilestoneProgress[] = []): string {
  const unlock = frame.unlock;
  switch (unlock.type) {
    case "free":
      return "Gratis para todo el mundo.";
    case "milestone": {
      const m = progress.find((p) => p.id === unlock.milestoneId) ?? MILESTONES.find((p) => p.id === unlock.milestoneId);
      if (!m) return "Se consigue al completar un hito.";
      if (state === "disponible") return `Conseguido con el hito «${m.title}».`;
      const current = "current" in m ? m.current : 0;
      return `${m.description} Llevas ${current} de ${m.goal}.`;
    }
    case "season": {
      const until = formatMonthDay(unlock.to);
      if (state === "disponible") return `Lo conseguiste en un evento. Es tuyo para siempre.`;
      if (state === "reclamable") return `Evento abierto: consíguelo antes del ${until} y será tuyo para siempre.`;
      return `Solo se puede conseguir del ${formatMonthDay(unlock.from)} al ${until}. Después es tuyo para siempre.`;
    }
    case "gift":
      return state === "disponible"
        ? "Un regalo de BeneficioDiario."
        : "Lo regala BeneficioDiario en ocasiones especiales. No se puede pedir.";
    case "shop":
      return "Exclusivo de la tienda, que aún no está abierta. Próximamente.";
  }
}

/* ───────────── Compartir y referidos ───────────── */

export const inviteUrl = (origin: string, code: string) => `${origin}/r/${encodeURIComponent(code)}`;
export const profileUrl = (origin: string, handle: string) => `${origin}/u/${encodeURIComponent(handle)}`;
export const registerWithRef = (code: string) => `/registro?${REFERRAL_PARAM}=${encodeURIComponent(code)}`;

/** Código de referido de un parámetro de URL, o null si no tiene el formato. */
export function parseReferralParam(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  return REFERRAL_CODE_RE.test(code) ? code : null;
}

/** Añade `ref=<code>` a una ruta interna (respeta la query que ya tenga). */
export function withReferral(href: string, code: string | null): string {
  if (!code) return href;
  return `${href}${href.includes("?") ? "&" : "?"}${REFERRAL_PARAM}=${encodeURIComponent(code)}`;
}

export function invitedLabel(count: number): string {
  if (count <= 0) return "Aún no hay nadie que haya empezado a usar la app con tu invitación.";
  if (count === 1) return "1 persona invitada por ti ya usa ControlDiario.";
  return `${count} personas invitadas por ti ya usan ControlDiario.`;
}

/**
 * Aplica el código de invitación tras entrar SIN bloquear ni retrasar la entrada más de `timeoutMs`:
 * nunca lanza, y si tarda, se sigue adelante (la petición termina por su cuenta).
 */
export async function applyReferralBestEffort(
  code: string | null,
  apply: (code: string) => Promise<unknown>,
  timeoutMs = 1500,
): Promise<void> {
  if (!code) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve()
        .then(() => apply(code))
        .catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    // Nunca debe impedir la entrada.
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Enlace "Denunciar este perfil" al correo de contacto. */
export function reportMailto(email: string, handle: string, origin: string): string {
  const subject = `Denuncia del perfil @${handle}`;
  const body = `Quiero denunciar este perfil público: ${profileUrl(origin, handle)}\n\nMotivo:\n`;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

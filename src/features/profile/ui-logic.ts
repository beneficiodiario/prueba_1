/**
 * Lógica pura de la interfaz del perfil (sin React ni DOM): validaciones en vivo, textos que
 * dependen de datos y enlaces. Se prueba en `ui-logic.test.ts`.
 */
import { translator, type Lang } from "@/lib/i18n";
import { MILESTONES, milestoneText, type Frame, type FrameState } from "./catalog";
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
export function handleError(value: string, lang: Lang = "es"): string | null {
  const t = translator(lang);
  if (value === "") return null;
  if (/[^a-z0-9._-]/.test(value)) {
    return t(
      "Usa solo letras sin tilde (a-z), números, punto, guion o guion bajo. Sin espacios.",
      "Use only unaccented letters (a-z), numbers, full stops, hyphens or underscores. No spaces.",
    );
  }
  if (value.length < HANDLE_MIN) return t(`Mínimo ${HANDLE_MIN} caracteres.`, `At least ${HANDLE_MIN} characters.`);
  if (value.length > HANDLE_MAX) return t(`Máximo ${HANDLE_MAX} caracteres.`, `No more than ${HANDLE_MAX} characters.`);
  if (!/^[a-z0-9]/.test(value) || !/[a-z0-9]$/.test(value)) {
    return t("Tiene que empezar y terminar por una letra o un número.", "It has to start and end with a letter or a number.");
  }
  if (!HANDLE_RE.test(value)) return t("Esa dirección no tiene un formato válido.", "That address isn’t in a valid format.");
  if (isReservedHandle(value)) return t("Esa dirección está reservada. Prueba con otra.", "That address is reserved. Try another one.");
  return null;
}

/* ───────────── Nombre público ───────────── */

export function displayNameError(raw: string, lang: Lang = "es"): string | null {
  const t = translator(lang);
  const value = raw.trim();
  if (!value) return t("Escribe el nombre que verán los demás.", "Enter the name other people will see.");
  if (value.length > MAX_DISPLAY_NAME) return t(`Máximo ${MAX_DISPLAY_NAME} caracteres.`, `No more than ${MAX_DISPLAY_NAME} characters.`);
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
export function photoFileError(file: { type: string; size: number }, lang: Lang = "es"): string | null {
  const t = translator(lang);
  if (file.type && !file.type.startsWith("image/")) return t("Ese archivo no es una imagen. Elige una foto JPG, PNG o WebP.", "That file isn’t an image. Choose a JPG, PNG or WebP photo.");
  // Antes de reducirla en el navegador se admiten fotos grandes de móvil.
  if (file.size > 25 * 1024 * 1024) return t("La foto es demasiado grande (más de 25 MB). Prueba con otra.", "The photo is too large (over 25 MB). Try another one.");
  if (file.size === 0) return t("El archivo está vacío.", "The file is empty.");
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

const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "12-01" → "1 de diciembre" ("1 December" en inglés). */
export function formatMonthDay(md: string, lang: Lang = "es"): string {
  const [m, d] = md.split("-").map(Number);
  const month = (lang === "en" ? MONTHS_EN : MONTHS)[(m ?? 1) - 1] ?? "";
  return lang === "en" ? `${d} ${month}` : `${d} de ${month}`;
}

/** "2026-12" → "diciembre de 2026" ("December 2026" en inglés). Si no se entiende, devuelve el texto tal cual. */
export function formatYearMonth(ym: string, lang: Lang = "es"): string {
  const match = /^(\d{4})-(\d{2})/.exec(ym);
  if (!match) return ym;
  const month = (lang === "en" ? MONTHS_EN : MONTHS)[Number(match[2]) - 1];
  if (!month) return ym;
  return lang === "en" ? `${month} ${match[1]}` : `${month} de ${match[1]}`;
}

/* ───────────── Marcos ───────────── */

export function frameStatusLabel(state: FrameState, inUse: boolean, lang: Lang = "es"): string {
  const t = translator(lang);
  if (inUse) return t("En uso", "In use");
  switch (state) {
    case "disponible":
      return t("Disponible", "Available");
    case "reclamable":
      return t("¡Consíguelo ya!", "Get it now!");
    case "proximamente":
      return t("Próximamente", "Coming soon");
    default:
      return t("Bloqueado", "Locked");
  }
}

/** Cómo se consigue un marco, en una frase. */
export function frameHowTo(
  frame: Frame,
  state: FrameState,
  progress: readonly MilestoneProgress[] = [],
  lang: Lang = "es",
): string {
  const t = translator(lang);
  const unlock = frame.unlock;
  const soon = state === "proximamente";
  switch (unlock.type) {
    case "free":
      return t("Gratis para todo el mundo.", "Free for everyone.");
    case "level":
      return state === "disponible"
        ? t(`Conseguido al llegar al nivel ${unlock.level}.`, `Earned by reaching level ${unlock.level}.`)
        : t(
            `Llega al nivel ${unlock.level}. Subes cerrando cada día y cumpliendo metas, en el inicio.`,
            `Reach level ${unlock.level}. You level up by closing each day and meeting goals, on the home screen.`,
          );
    case "milestone": {
      const m = MILESTONES.find((p) => p.id === unlock.milestoneId);
      if (!m) return t("Se consigue al completar un hito.", "Earned by completing a milestone.");
      const text = milestoneText(m, lang);
      if (soon) return t(`Se conseguirá con el hito «${text.title}». Próximamente.`, `You’ll earn it with the “${text.title}” milestone. Coming soon.`);
      if (state === "disponible") return t(`Conseguido con el hito «${text.title}».`, `Earned with the “${text.title}” milestone.`);
      const current = progress.find((p) => p.id === m.id)?.current ?? 0;
      return t(`${text.description} Llevas ${current} de ${m.goal}.`, `${text.description} You’re at ${current} of ${m.goal}.`);
    }
    case "season": {
      if (soon) return t("Se podrá conseguir durante su evento. Próximamente.", "You’ll be able to get it during its event. Coming soon.");
      const until = formatMonthDay(unlock.to, lang);
      if (state === "disponible") return t("Lo conseguiste en un evento. Es tuyo para siempre.", "You got it during an event. It’s yours for good.");
      if (state === "reclamable") return t(`Evento abierto: consíguelo antes del ${until} y será tuyo para siempre.`, `Event open: get it by ${until} and it’s yours for good.`);
      return t(
        `Solo se puede conseguir del ${formatMonthDay(unlock.from)} al ${until}. Después es tuyo para siempre.`,
        `Only available from ${formatMonthDay(unlock.from, lang)} to ${until}. After that, it’s yours for good.`,
      );
    }
    case "gift":
      if (soon) return t("Lo regalará BeneficioDiario en ocasiones especiales. Próximamente.", "BeneficioDiario will give it out on special occasions. Coming soon.");
      return state === "disponible"
        ? t("Un regalo de BeneficioDiario.", "A gift from BeneficioDiario.")
        : t(
          "Lo regala BeneficioDiario en ocasiones especiales. No se puede pedir.",
          "BeneficioDiario gives it out on special occasions. It can’t be requested.",
        );
    case "shop":
      return t(
        "Exclusivo de la tienda, que aún no está abierta. Próximamente.",
        "Exclusive to the shop, which isn’t open yet. Coming soon.",
      );
  }
}

/* ───────────── Compartir y referidos ───────────── */

/** Enlace de invitación, con la dirección pública si la tiene o con su código. */
export const inviteUrl = (origin: string, key: string) => `${origin}/r/${encodeURIComponent(key)}`;
export const profilePath = (handle: string) => `/u/${encodeURIComponent(handle)}`;
export const profileUrl = (origin: string, handle: string) => `${origin}${profilePath(handle)}`;
/** Una cuenta que alguien comparte en su perfil público. */
export const sharedAccountPath = (handle: string, accountId: string) => `${profilePath(handle)}/cuenta/${encodeURIComponent(accountId)}`;
export const registerWithRef = (code: string) => `/registro?${REFERRAL_PARAM}=${encodeURIComponent(code)}`;

/** Código de referido de un parámetro de URL, o null si no tiene el formato. */
export function parseReferralParam(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  return REFERRAL_CODE_RE.test(code) ? code : null;
}

/** Añade `ref=<code>` a una ruta interna (respeta la query y el ancla que ya tenga). */
export function withReferral(href: string, code: string | null): string {
  if (!code) return href;
  const [path, hash] = href.split("#", 2);
  return `${path}${path.includes("?") ? "&" : "?"}${REFERRAL_PARAM}=${encodeURIComponent(code)}${hash === undefined ? "" : `#${hash}`}`;
}

/**
 * De lo que escribe o abre una persona a la clave de quien invita: vale el enlace entero (de
 * invitación o de perfil), la @dirección o el código. null si no puede ser ninguna de esas cosas.
 */
export function normalizeInviteKey(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  const path = value.trim().replace(/^[a-z]+:\/\/[^/]*/i, "").split(/[?#]/, 1)[0].replace(/\/+$/, "");
  const key = path.slice(path.lastIndexOf("/") + 1).replace(/^@+/, "").toLowerCase();
  // Los códigos caben en el formato de las direcciones.
  return HANDLE_RE.test(key) ? key : null;
}

export function invitedLabel(count: number, lang: Lang = "es"): string {
  const t = translator(lang);
  if (count <= 0) return t("Aún no hay nadie que haya empezado a usar la app con tu invitación.", "No one has started using the app with your invite yet.");
  if (count === 1) return t("1 persona invitada por ti ya usa Velora.", "1 person you invited is already using Velora.");
  return t(`${count} personas invitadas por ti ya usan Velora.`, `${count} people you invited are already using Velora.`);
}

/** Personas que han creado su cuenta y aún no han apuntado nada. */
export function pendingLabel(count: number, lang: Lang = "es"): string {
  const t = translator(lang);
  if (count === 1) return t("1 persona se ha registrado y aún no ha apuntado nada: contará cuando lo haga.", "1 person has signed up but hasn’t added anything yet: they’ll count once they do.");
  return t(`${count} personas se han registrado y aún no han apuntado nada: contarán cuando lo hagan.`, `${count} people have signed up but haven’t added anything yet: they’ll count once they do.`);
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
export function reportMailto(email: string, handle: string, origin: string, lang: Lang = "es"): string {
  const t = translator(lang);
  const subject = t(`Denuncia del perfil @${handle}`, `Report of profile @${handle}`);
  const body = t(
    `Quiero denunciar este perfil público: ${profileUrl(origin, handle)}\n\nMotivo:\n`,
    `I want to report this public profile: ${profileUrl(origin, handle)}\n\nReason:\n`,
  );
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

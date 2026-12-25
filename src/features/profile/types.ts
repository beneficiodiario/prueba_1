/** Contrato entre el servidor del perfil y su interfaz. Módulo puro. */
import type { FrameId, FrameState, MetricId, Metrics } from "./catalog";
import type { Shareable, ShareChange, ShareSettings } from "./share";

export const HANDLE_RE = /^[a-z0-9](?:[a-z0-9._-]{1,18}[a-z0-9])$/;
export const RESERVED_HANDLES: readonly string[] = [
  "admin", "administrador", "soporte", "ayuda", "api", "app", "login", "registro", "legal", "perfil",
  "beneficiodiario", "controldiario", "velora", "oficial", "root", "sistema", "contacto",
];
/** Marcas que nadie puede usar como nombre ni dirección (ni con puntos o guiones entre medias). */
export const RESERVED_BRANDS: readonly string[] = ["beneficiodiario", "controldiario", "velora"];

/**
 * Dirección reservada: una de la lista, una que quitando `.`, `_` y `-` da una de la lista
 * ("a.d.m.i.n") o una que contiene una marca de la casa ("beneficio-diario.es").
 */
export function isReservedHandle(handle: string): boolean {
  const folded = handle.toLowerCase().replace(/[._-]/g, "");
  return RESERVED_HANDLES.includes(handle) || RESERVED_HANDLES.includes(folded) || RESERVED_BRANDS.some((w) => folded.includes(w));
}

export const MAX_DISPLAY_NAME = 40;
/** Subida máxima de la foto antes de recodificarla (el servidor la deja en 256×256 WebP). */
export const MAX_AVATAR_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Código de referido: 8 caracteres sin ambigüedades. */
export const REFERRAL_CODE_RE = /^[a-hj-np-z2-9]{8}$/;
/** Parámetro de URL con el que el código llega a /registro. */
export const REFERRAL_PARAM = "ref";

export interface MyProfile {
  displayName: string;
  /** Dirección pública /u/<handle>; null si aún no ha elegido una. */
  handle: string | null;
  isPublic: boolean;
  frameId: FrameId;
  /** Cambia cada vez que se sube una foto (para la caché); null sin foto. */
  avatarVersion: number | null;
  referralCode: string;
  /** Quién sale en su página de invitación: el nombre que ha elegido o su @dirección. null: nadie. */
  inviteName: string | null;
  share: ShareSettings;
}

export interface MilestoneProgress {
  id: string;
  title: string;
  description: string;
  metric: MetricId;
  goal: number;
  /** Acotado a `goal`. */
  current: number;
  done: boolean;
  frameId: FrameId;
}

export interface ProfileOverview {
  profile: MyProfile;
  metrics: Metrics;
  milestones: MilestoneProgress[];
  frames: { id: FrameId; state: FrameState }[];
  /** Personas invitadas que ya usan la app. */
  referrals: number;
  /** Personas que han creado su cuenta con la invitación y aún no han apuntado nada. */
  pendingReferrals: number;
  /** Cuenta recién creada y sin invitación aplicada: aún puede decir quién le invitó. */
  canClaimInvite: boolean;
  /** Lo que tiene para enseñar en su perfil público. */
  shareable: Shareable;
  /** Marcos conseguidos justo en esta carga (para celebrarlos). */
  newlyUnlocked: FrameId[];
}

export interface ProfileUpdateInput {
  displayName?: string;
  handle?: string | null;
  isPublic?: boolean;
  frameId?: FrameId;
  share?: ShareChange;
}

/** Cabecera de /u/<handle>, la misma para todo el mundo. Lo que comparte va aparte (`share.ts`). */
export interface PublicProfile {
  handle: string;
  displayName: string;
  frameId: FrameId;
  avatarVersion: number | null;
  referralCode: string;
  /** Hitos conseguidos (título y descripción). */
  badges: { id: string; title: string; description: string }[];
  /** "YYYY-MM". */
  memberSince: string;
}

/** Alguien a quien se ha bloqueado, tal como se enseña en «Mi perfil». */
export interface BlockedProfile {
  /** Clave para desbloquear. */
  key: string;
  /** Dirección que tenía al bloquearla. */
  handle: string;
  at: number;
}

/** Para la cabecera de la app. */
export interface HeaderProfile {
  frameId: FrameId;
  avatarVersion: number | null;
}

export const avatarUrl = (version: number) => `/api/profile/avatar?v=${version}`;
/** La foto propia que toca enseñar: la que subió o, si no, la de la cuenta con la que entra (Google, X). */
export const ownPhotoUrl = (avatarVersion: number | null, accountImage: string | null) =>
  avatarVersion !== null ? avatarUrl(avatarVersion) : accountImage;
export const publicAvatarUrl = (handle: string, version: number) => `/api/public/avatar/${encodeURIComponent(handle)}?v=${version}`;

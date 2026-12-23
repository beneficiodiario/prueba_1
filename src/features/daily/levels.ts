import type { FrameId } from "@/features/profile/catalog";
import { FRAMES } from "@/features/profile/catalog";

/** Experiencia y niveles. Solo dan marcos: si dieran algo con valor, habría que vigilar las trampas. */

/** Cerrar el día de ayer. */
export const CLOSE_XP = 10;
/** Fallar también suma: así esconder un gasto apenas compensa. */
export const MISSED_XP = 5;
export const VELORA_XP = 15;
export const PERSONAL_XP = 10;

/** Experiencia total con la que se llega al nivel `n`. */
export const xpForLevel = (n: number): number => 15 * (n - 1) * (n + 2);

export function levelOf(xp: number): number {
  let n = 1;
  while (xpForLevel(n + 1) <= xp) n++;
  return n;
}

/** Marcos que se consiguen al pasar de un nivel a otro. */
export const framesBetween = (before: number, after: number): FrameId[] =>
  FRAMES.filter((f) => f.unlock.type === "level" && f.unlock.level > before && f.unlock.level <= after).map((f) => f.id);

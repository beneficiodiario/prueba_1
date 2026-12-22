/** Guía «Por dónde empezar» del inicio: qué se enseña según lo que ya haya en la cuenta. */

/**
 * Fecha de estreno. Las cuentas anteriores solo ven la guía mientras están vacías: así quien ya
 * tenía datos no se encuentra una lista de primeros pasos.
 */
export const GUIDE_SINCE = Date.parse("2026-12-22T10:00:00Z");

export interface GuideSteps {
  expense: boolean;
  investment: boolean;
  wallet: boolean;
}

/**
 * - `start`: cuenta vacía, la guía es lo principal del inicio;
 * - `progress`: ya hay algo, se marca lo hecho y lo demás queda como opcional;
 * - `completed`: los tres pasos hechos, falta guardarlo en `onboardingDone`;
 * - `hidden`: nada que enseñar.
 */
export type GuideStatus = "start" | "progress" | "completed" | "hidden";

export interface GuideInput {
  /** `onboardingDone`: la terminó o la ocultó. */
  done: boolean;
  /** Alta de la cuenta, en milisegundos. */
  accountCreatedAt: number;
  /** No hay nada apuntado en ninguna parte de la aplicación. */
  empty: boolean;
  /** Algún bloque no se ha podido cargar: no se sabe si la cuenta está vacía. */
  loadFailed: boolean;
  steps: GuideSteps;
}

export function guideStatus({ done, accountCreatedAt, empty, loadFailed, steps }: GuideInput): GuideStatus {
  if (done || loadFailed) return "hidden";
  if (empty) return "start";
  if (!(accountCreatedAt >= GUIDE_SINCE)) return "hidden";
  return steps.expense && steps.investment && steps.wallet ? "completed" : "progress";
}

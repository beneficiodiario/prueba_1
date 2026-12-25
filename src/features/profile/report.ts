/** Denuncias de perfiles públicos y de personas de una cuenta compartida. Módulo puro: lo usan el formulario y el servidor. */
import type { Lang } from "@/lib/i18n";

export const REPORT_REASONS = [
  { id: "inapropiado", es: "Foto o nombre inapropiados", en: "Inappropriate photo or name" },
  { id: "acoso", es: "Acoso, odio o amenazas", en: "Harassment, hate or threats" },
  { id: "suplantacion", es: "Se hace pasar por otra persona o marca", en: "Pretends to be someone else or a brand" },
  { id: "engano", es: "Engaño, estafa o publicidad", en: "Deception, scam or advertising" },
  { id: "menores", es: "Pone en riesgo a un menor", en: "Puts a child at risk" },
  { id: "otro", es: "Otro motivo", en: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];

export const REPORT_REASON_IDS = REPORT_REASONS.map((r) => r.id) as [ReportReason, ...ReportReason[]];

export const MAX_REPORT_DETAILS = 500;

export const reasonText = (id: ReportReason, lang: Lang): string => REPORT_REASONS.find((r) => r.id === id)![lang];

/** Un perfil público, o alguien de una cuenta compartida (`id` es el de la cuenta o, para quien se ha unido, el de su acceso). */
export type ReportTarget = { kind: "profile"; handle: string } | { kind: "account"; id: string };

/** En una cuenta puede haber varias personas: hay que decir quién. */
export const needsDetails = (kind: ReportTarget["kind"], reason: ReportReason | ""): boolean => kind === "account" || reason === "otro";

export interface ReportInput {
  target: ReportTarget;
  reason: ReportReason;
  details?: string;
}

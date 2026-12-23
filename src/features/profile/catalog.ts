/**
 * Catálogo de marcos de perfil e hitos. Módulo puro (servidor y cliente).
 *
 * Reglas del producto:
 *  - Los hitos cuentan HÁBITOS (movimientos, tickets, días, referidos…), nunca importes:
 *    así se pueden enseñar en el perfil público sin revelar nada de dinero.
 *  - Un marco conseguido se queda para siempre, aunque después se borren datos o pase la fecha.
 *  - La tienda de pago aún no cobra: sus marcos se enseñan como "Próximamente".
 *  - Mientras `FRAME_UNLOCKS_OPEN` sea false, solo se pueden usar los marcos gratis y los de nivel
 *    (`src/features/daily`): los demás (hitos, eventos, regalos y tienda) se enseñan como "Próximamente".
 */

import { translator, type Lang } from "@/lib/i18n";

export type MetricId =
  | "movimientos"
  | "tickets"
  | "dias" // días distintos con algún movimiento
  | "meses" // meses distintos con algún movimiento
  | "inversiones"
  | "wallets"
  | "presupuestos"
  | "referidos"; // personas invitadas que ya han apuntado su primer movimiento

export type Metrics = Record<MetricId, number>;

export interface Milestone {
  id: string;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  metric: MetricId;
  goal: number;
  /** Marco que se consigue. */
  frameId: FrameId;
}

export type FrameGroup = "gratis" | "nivel" | "hito" | "evento" | "regalo" | "tienda";

export type FrameUnlock =
  | { type: "free" }
  /** Al llegar a ese nivel en «Tu día». */
  | { type: "level"; level: number }
  | { type: "milestone"; milestoneId: string }
  /** Se puede conseguir entre esas fechas ("MM-DD", inclusivas; puede cruzar el año). */
  | { type: "season"; from: string; to: string }
  | { type: "gift" }
  | { type: "shop" };

export type FrameId =
  | "ninguno"
  | "cian"
  | "oceano"
  | "punteado"
  | "marea"
  | "oleaje"
  | "caudal"
  | "primer-paso"
  | "cazatickets"
  | "constante"
  | "veterano"
  | "inversor"
  | "guardian"
  | "planificador"
  | "embajador"
  | "lider"
  | "leyenda"
  | "navidad"
  | "halloween"
  | "san-valentin"
  | "verano"
  | "regalo"
  | "fundador"
  | "oro"
  | "neon"
  | "holograma";

export interface Frame {
  id: FrameId;
  name: string;
  group: FrameGroup;
  unlock: FrameUnlock;
  /** Va al final: `scripts/lib/kv-admin.mjs` lee `id`, `name` y `group` seguidos. */
  nameEn: string;
}

export const FRAMES: readonly Frame[] = [
  { id: "ninguno", name: "Sin marco", group: "gratis", unlock: { type: "free" }, nameEn: "No frame" },
  { id: "cian", name: "Aro BeneficioDiario", group: "gratis", unlock: { type: "free" }, nameEn: "BeneficioDiario ring" },
  { id: "oceano", name: "Océano", group: "gratis", unlock: { type: "free" }, nameEn: "Ocean" },
  { id: "punteado", name: "Punteado", group: "gratis", unlock: { type: "free" }, nameEn: "Dotted" },
  { id: "marea", name: "Marea", group: "nivel", unlock: { type: "level", level: 5 }, nameEn: "Tide" },
  { id: "oleaje", name: "Oleaje", group: "nivel", unlock: { type: "level", level: 10 }, nameEn: "Swell" },
  { id: "caudal", name: "Caudal", group: "nivel", unlock: { type: "level", level: 20 }, nameEn: "Current" },
  { id: "primer-paso", name: "Primer paso", group: "hito", unlock: { type: "milestone", milestoneId: "primer-movimiento" }, nameEn: "First step" },
  { id: "cazatickets", name: "Cazatickets", group: "hito", unlock: { type: "milestone", milestoneId: "diez-tickets" }, nameEn: "Receipt hunter" },
  { id: "constante", name: "Constancia", group: "hito", unlock: { type: "milestone", milestoneId: "treinta-dias" }, nameEn: "Consistency" },
  { id: "veterano", name: "Veterano", group: "hito", unlock: { type: "milestone", milestoneId: "seis-meses" }, nameEn: "Veteran" },
  { id: "inversor", name: "Inversor", group: "hito", unlock: { type: "milestone", milestoneId: "primera-inversion" }, nameEn: "Investor" },
  { id: "guardian", name: "Guardián", group: "hito", unlock: { type: "milestone", milestoneId: "primera-wallet" }, nameEn: "Guardian" },
  { id: "planificador", name: "Planificador", group: "hito", unlock: { type: "milestone", milestoneId: "primer-presupuesto" }, nameEn: "Planner" },
  { id: "embajador", name: "Embajador", group: "hito", unlock: { type: "milestone", milestoneId: "referido-1" }, nameEn: "Ambassador" },
  { id: "lider", name: "Líder", group: "hito", unlock: { type: "milestone", milestoneId: "referidos-5" }, nameEn: "Leader" },
  { id: "leyenda", name: "Leyenda", group: "hito", unlock: { type: "milestone", milestoneId: "referidos-15" }, nameEn: "Legend" },
  { id: "navidad", name: "Navidad", group: "evento", unlock: { type: "season", from: "12-01", to: "01-06" }, nameEn: "Christmas" },
  { id: "halloween", name: "Halloween", group: "evento", unlock: { type: "season", from: "10-20", to: "11-02" }, nameEn: "Halloween" },
  { id: "san-valentin", name: "San Valentín", group: "evento", unlock: { type: "season", from: "02-07", to: "02-16" }, nameEn: "Valentine’s Day" },
  { id: "verano", name: "Verano", group: "evento", unlock: { type: "season", from: "06-21", to: "08-31" }, nameEn: "Summer" },
  { id: "regalo", name: "Regalo", group: "regalo", unlock: { type: "gift" }, nameEn: "Gift" },
  { id: "fundador", name: "Fundador", group: "regalo", unlock: { type: "gift" }, nameEn: "Founder" },
  { id: "oro", name: "Oro", group: "tienda", unlock: { type: "shop" }, nameEn: "Gold" },
  { id: "neon", name: "Neón", group: "tienda", unlock: { type: "shop" }, nameEn: "Neon" },
  { id: "holograma", name: "Holograma", group: "tienda", unlock: { type: "shop" }, nameEn: "Hologram" },
];

export const FRAME_GROUPS: readonly { id: FrameGroup; title: string; hint: string; titleEn: string; hintEn: string }[] = [
  { id: "gratis", title: "Gratis", hint: "Disponibles desde el primer día.", titleEn: "Free", hintEn: "Available from day one." },
  { id: "nivel", title: "Por nivel", hint: "Se consiguen subiendo de nivel al cerrar cada día, en el inicio.", titleEn: "Level frames", hintEn: "Earn them by levelling up as you close each day, on the home screen." },
  { id: "hito", title: "Por hitos", hint: "Se consiguen usando la app e invitando.", titleEn: "Milestone frames", hintEn: "Earn them by using the app and inviting people." },
  { id: "evento", title: "Eventos", hint: "Solo se pueden conseguir en sus fechas; luego son tuyos.", titleEn: "Events", hintEn: "Only available on certain dates; after that, they’re yours." },
  { id: "regalo", title: "Regalos", hint: "Los entrega BeneficioDiario.", titleEn: "Gifts", hintEn: "Given out by BeneficioDiario." },
  { id: "tienda", title: "Tienda", hint: "Exclusivos de pago.", titleEn: "Shop", hintEn: "Paid exclusives." },
];

export const MILESTONES: readonly Milestone[] = [
  {
    id: "primer-movimiento",
    title: "Primer paso",
    titleEn: "First step",
    description: "Apunta tu primer movimiento.",
    descriptionEn: "Add your first transaction.",
    metric: "movimientos",
    goal: 1,
    frameId: "primer-paso",
  },
  {
    id: "diez-tickets",
    title: "Cazatickets",
    titleEn: "Receipt hunter",
    description: "Guarda 10 tickets escaneados.",
    descriptionEn: "Save 10 scanned receipts.",
    metric: "tickets",
    goal: 10,
    frameId: "cazatickets",
  },
  {
    id: "treinta-dias",
    title: "Constancia",
    titleEn: "Consistency",
    description: "Apunta movimientos en 30 días distintos.",
    descriptionEn: "Add transactions on 30 different days.",
    metric: "dias",
    goal: 30,
    frameId: "constante",
  },
  {
    id: "seis-meses",
    title: "Veterano",
    titleEn: "Veteran",
    description: "Ten movimientos en 6 meses distintos.",
    descriptionEn: "Have transactions in 6 different months.",
    metric: "meses",
    goal: 6,
    frameId: "veterano",
  },
  {
    id: "primera-inversion",
    title: "Inversor",
    titleEn: "Investor",
    description: "Añade tu primera inversión.",
    descriptionEn: "Add your first investment.",
    metric: "inversiones",
    goal: 1,
    frameId: "inversor",
  },
  {
    id: "primera-wallet",
    title: "Guardián",
    titleEn: "Guardian",
    description: "Conecta una wallet en solo lectura.",
    descriptionEn: "Connect a read-only wallet.",
    metric: "wallets",
    goal: 1,
    frameId: "guardian",
  },
  {
    id: "primer-presupuesto",
    title: "Planificador",
    titleEn: "Planner",
    description: "Crea tu primer presupuesto.",
    descriptionEn: "Create your first budget.",
    metric: "presupuestos",
    goal: 1,
    frameId: "planificador",
  },
  {
    id: "referido-1",
    title: "Embajador",
    titleEn: "Ambassador",
    description: "Una persona invitada por ti empieza a usar la app.",
    descriptionEn: "Someone you invited starts using the app.",
    metric: "referidos",
    goal: 1,
    frameId: "embajador",
  },
  {
    id: "referidos-5",
    title: "Líder",
    titleEn: "Leader",
    description: "5 personas invitadas por ti.",
    descriptionEn: "5 people invited by you.",
    metric: "referidos",
    goal: 5,
    frameId: "lider",
  },
  {
    id: "referidos-15",
    title: "Leyenda",
    titleEn: "Legend",
    description: "15 personas invitadas por ti.",
    descriptionEn: "15 people invited by you.",
    metric: "referidos",
    goal: 15,
    frameId: "leyenda",
  },
];

export const DEFAULT_FRAME: FrameId = "cian";

/**
 * Lanzamiento de los marcos de hitos, eventos y regalos. Los de nivel no dependen de esto. Con false todos salen como
 * "Próximamente" y nadie puede ponérselos ni reclamarlos, aunque ya los tenga guardados: lo
 * conseguido no se borra y vuelve a estar disponible al pasarlo a true.
 */
export const FRAME_UNLOCKS_OPEN = false;

/** Nombre del marco en el idioma pedido. */
export function frameName(frame: Frame, lang: Lang = "es"): string {
  return translator(lang)(frame.name, frame.nameEn);
}

/** Título y descripción de un hito en el idioma pedido. */
export function milestoneText(milestone: Milestone, lang: Lang = "es"): { title: string; description: string } {
  const t = translator(lang);
  return { title: t(milestone.title, milestone.titleEn), description: t(milestone.description, milestone.descriptionEn) };
}

export function findFrame(id: string): Frame | undefined {
  return FRAMES.find((f) => f.id === id);
}

export function isFrameId(id: unknown): id is FrameId {
  return typeof id === "string" && FRAMES.some((f) => f.id === id);
}

/** ¿Está abierto el evento en la fecha dada ("YYYY-MM-DD")? Admite ventanas que cruzan el año. */
export function isSeasonOpen(window: { from: string; to: string }, today: string): boolean {
  const day = today.slice(5, 10);
  return window.from <= window.to ? day >= window.from && day <= window.to : day >= window.from || day <= window.to;
}

export function reachedMilestones(metrics: Metrics): Milestone[] {
  return MILESTONES.filter((m) => metrics[m.metric] >= m.goal);
}

export type FrameState =
  /** Ya es tuyo (o es gratis): se puede usar. */
  | "disponible"
  /** Evento abierto: se puede conseguir ahora. */
  | "reclamable"
  | "bloqueado"
  /** Aún no se puede conseguir: la tienda no vende, o los marcos no se han lanzado. */
  | "proximamente";

export function frameState(
  frame: Frame,
  unlocked: ReadonlySet<string>,
  today: string,
  open: boolean = FRAME_UNLOCKS_OPEN,
): FrameState {
  if (frame.unlock.type === "free") return "disponible";
  if (frame.unlock.type === "level") return unlocked.has(frame.id) ? "disponible" : "bloqueado";
  if (!open || frame.unlock.type === "shop") return "proximamente";
  if (unlocked.has(frame.id)) return "disponible";
  if (frame.unlock.type === "season" && isSeasonOpen(frame.unlock, today)) return "reclamable";
  return "bloqueado";
}

/** Marco que se enseña: el guardado si hoy se puede usar; si no, el de por defecto (lo guardado no se toca). */
export function shownFrame(id: FrameId, open: boolean = FRAME_UNLOCKS_OPEN): FrameId {
  const type = findFrame(id)?.unlock.type;
  return open || type === "free" || type === "level" ? id : DEFAULT_FRAME;
}

/**
 * Catálogo de marcos de perfil e hitos. Módulo puro (servidor y cliente).
 *
 * Reglas del producto:
 *  - Los hitos cuentan HÁBITOS (movimientos, tickets, días, referidos…), nunca importes:
 *    así se pueden enseñar en el perfil público sin revelar nada de dinero.
 *  - Un marco conseguido se queda para siempre, aunque después se borren datos o pase la fecha.
 *  - La tienda de pago aún no cobra: sus marcos se enseñan como "Próximamente".
 */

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
  description: string;
  metric: MetricId;
  goal: number;
  /** Marco que se consigue. */
  frameId: FrameId;
}

export type FrameGroup = "gratis" | "hito" | "evento" | "regalo" | "tienda";

export type FrameUnlock =
  | { type: "free" }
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
}

export const FRAMES: readonly Frame[] = [
  { id: "ninguno", name: "Sin marco", group: "gratis", unlock: { type: "free" } },
  { id: "cian", name: "Aro BeneficioDiario", group: "gratis", unlock: { type: "free" } },
  { id: "oceano", name: "Océano", group: "gratis", unlock: { type: "free" } },
  { id: "punteado", name: "Punteado", group: "gratis", unlock: { type: "free" } },
  { id: "primer-paso", name: "Primer paso", group: "hito", unlock: { type: "milestone", milestoneId: "primer-movimiento" } },
  { id: "cazatickets", name: "Cazatickets", group: "hito", unlock: { type: "milestone", milestoneId: "diez-tickets" } },
  { id: "constante", name: "Constancia", group: "hito", unlock: { type: "milestone", milestoneId: "treinta-dias" } },
  { id: "veterano", name: "Veterano", group: "hito", unlock: { type: "milestone", milestoneId: "seis-meses" } },
  { id: "inversor", name: "Inversor", group: "hito", unlock: { type: "milestone", milestoneId: "primera-inversion" } },
  { id: "guardian", name: "Guardián", group: "hito", unlock: { type: "milestone", milestoneId: "primera-wallet" } },
  { id: "planificador", name: "Planificador", group: "hito", unlock: { type: "milestone", milestoneId: "primer-presupuesto" } },
  { id: "embajador", name: "Embajador", group: "hito", unlock: { type: "milestone", milestoneId: "referido-1" } },
  { id: "lider", name: "Líder", group: "hito", unlock: { type: "milestone", milestoneId: "referidos-5" } },
  { id: "leyenda", name: "Leyenda", group: "hito", unlock: { type: "milestone", milestoneId: "referidos-15" } },
  { id: "navidad", name: "Navidad", group: "evento", unlock: { type: "season", from: "12-01", to: "01-06" } },
  { id: "halloween", name: "Halloween", group: "evento", unlock: { type: "season", from: "10-20", to: "11-02" } },
  { id: "san-valentin", name: "San Valentín", group: "evento", unlock: { type: "season", from: "02-07", to: "02-16" } },
  { id: "verano", name: "Verano", group: "evento", unlock: { type: "season", from: "06-21", to: "08-31" } },
  { id: "regalo", name: "Regalo", group: "regalo", unlock: { type: "gift" } },
  { id: "fundador", name: "Fundador", group: "regalo", unlock: { type: "gift" } },
  { id: "oro", name: "Oro", group: "tienda", unlock: { type: "shop" } },
  { id: "neon", name: "Neón", group: "tienda", unlock: { type: "shop" } },
  { id: "holograma", name: "Holograma", group: "tienda", unlock: { type: "shop" } },
];

export const FRAME_GROUPS: readonly { id: FrameGroup; title: string; hint: string }[] = [
  { id: "gratis", title: "Gratis", hint: "Disponibles desde el primer día." },
  { id: "hito", title: "Por hitos", hint: "Se consiguen usando la app e invitando." },
  { id: "evento", title: "Eventos", hint: "Solo se pueden conseguir en sus fechas; luego son tuyos." },
  { id: "regalo", title: "Regalos", hint: "Los entrega BeneficioDiario." },
  { id: "tienda", title: "Tienda", hint: "Exclusivos de pago. Próximamente." },
];

export const MILESTONES: readonly Milestone[] = [
  { id: "primer-movimiento", title: "Primer paso", description: "Apunta tu primer movimiento.", metric: "movimientos", goal: 1, frameId: "primer-paso" },
  { id: "diez-tickets", title: "Cazatickets", description: "Guarda 10 tickets escaneados.", metric: "tickets", goal: 10, frameId: "cazatickets" },
  { id: "treinta-dias", title: "Constancia", description: "Apunta movimientos en 30 días distintos.", metric: "dias", goal: 30, frameId: "constante" },
  { id: "seis-meses", title: "Veterano", description: "Ten movimientos en 6 meses distintos.", metric: "meses", goal: 6, frameId: "veterano" },
  { id: "primera-inversion", title: "Inversor", description: "Añade tu primera inversión.", metric: "inversiones", goal: 1, frameId: "inversor" },
  { id: "primera-wallet", title: "Guardián", description: "Conecta una wallet en solo lectura.", metric: "wallets", goal: 1, frameId: "guardian" },
  { id: "primer-presupuesto", title: "Planificador", description: "Crea tu primer presupuesto.", metric: "presupuestos", goal: 1, frameId: "planificador" },
  { id: "referido-1", title: "Embajador", description: "Una persona invitada por ti empieza a usar la app.", metric: "referidos", goal: 1, frameId: "embajador" },
  { id: "referidos-5", title: "Líder", description: "5 personas invitadas por ti.", metric: "referidos", goal: 5, frameId: "lider" },
  { id: "referidos-15", title: "Leyenda", description: "15 personas invitadas por ti.", metric: "referidos", goal: 15, frameId: "leyenda" },
];

export const DEFAULT_FRAME: FrameId = "cian";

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
  /** De la tienda, que aún no vende. */
  | "proximamente";

export function frameState(frame: Frame, unlocked: ReadonlySet<string>, today: string): FrameState {
  if (frame.unlock.type === "free" || unlocked.has(frame.id)) return "disponible";
  if (frame.unlock.type === "shop") return "proximamente";
  if (frame.unlock.type === "season" && isSeasonOpen(frame.unlock, today)) return "reclamable";
  return "bloqueado";
}

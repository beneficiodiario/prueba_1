import { ArrowLeftRight, BellDot, Coins, FileText, Scale, type LucideIcon } from "lucide-react";
import { routes } from "@/lib/site";

/** Herramientas de Investor, en el orden de las pestañas. Módulo compartido. */
export const TOOLS = [
  { id: "indice", icon: Scale, label: { es: "Índice", en: "Index" } },
  { id: "dividendos", icon: Coins, label: { es: "Dividendos", en: "Dividends" } },
  { id: "reparto", icon: ArrowLeftRight, label: { es: "Reparto", en: "Allocation" } },
  { id: "alertas", icon: BellDot, label: { es: "Alertas", en: "Alerts" } },
  { id: "impuestos", icon: FileText, label: { es: "Impuestos", en: "Taxes" } },
] as const satisfies readonly { id: string; icon: LucideIcon; label: { es: string; en: string } }[];

export type ToolId = (typeof TOOLS)[number]["id"];

export const toolUrl = (id: ToolId) => `${routes.investor}?ver=${id}`;

export const parseTool = (value: unknown): ToolId => TOOLS.find((t) => t.id === value)?.id ?? TOOLS[0].id;

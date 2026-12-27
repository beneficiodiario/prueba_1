import "server-only";
import { recurringSource } from "@/features/recurring/agenda";
import type { AgendaSource } from "./types";

/**
 * De dónde salen las fechas de la agenda. Para añadir las de otra función (dividendos, vencimientos…),
 * exporta un `AgendaSource` desde ella y ponlo aquí. Solo lee: si falla, las demás salen igual.
 */
export const agendaSources: readonly AgendaSource[] = [recurringSource];

import type { ISODate } from "@/lib/dates";

/** Mecánica diaria («Tu día»): experiencia, racha y metas de una persona. */
export interface DailyState {
  /** Experiencia total. Solo da niveles y marcos: no se cambia por nada. */
  xp: number;
  /** Último día que entró y pulsó el botón (cerrando así el anterior). */
  lastDay: ISODate;
  streak: number;
  /** De aquí sale el orden en el que le van tocando las metas de Velora. */
  seed: number;
  /** Metas de Velora que ya le han salido, en orden (posiciones en `PAIRS`). */
  seen: number[];
  /** Metas propias que ha ido eligiendo, cada una desde su día. Vale la última que ha empezado. */
  personal: PersonalPlan[];
  /** Los últimos días, del más antiguo al más reciente. */
  days: DailyRecord[];
  createdAt: number;
  updatedAt: number;
}

export interface PersonalPlan {
  /** Id de `PERSONAL_GROUPS`; null = ha quitado la suya. */
  goal: string | null;
  /** Días de la semana en los que cuenta: 1 = lunes … 7 = domingo. */
  weekdays: number[];
  from: ISODate;
}

export interface DailyRecord {
  date: ISODate;
  /** Ese día pulsó el botón. Sin esto, el registro solo guarda cómo se cerró. */
  entered: boolean;
  /** Meta de Velora de ese día (posición en `PAIRS`). */
  velora: number | null;
  /** Ya cambió ese día la meta de Velora por otra. */
  swapped?: boolean;
  /** Cuándo se cerró. Falta mientras el día sigue abierto. */
  closedAt?: number;
  veloraMet?: boolean;
  personal?: { goal: string; met: boolean };
}

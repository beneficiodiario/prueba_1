import type { Lang } from "@/lib/i18n";

/** Qué cifra acompaña a lo gastado: la misma que encabeza el inicio. */
export type BalanceKind = "netWorth" | "money" | "investments" | "month";

/** Resumen para el widget de la app móvil. Los textos los escribe el dispositivo, en su idioma. */
export interface DeviceSummary {
  currency: string;
  /** Primer día del mes al que se refiere lo gastado. */
  month: string;
  spentCents: number;
  /** Falta algún tipo de cambio para sumarlo todo. */
  spentApproximate: boolean;
  balance: { kind: BalanceKind; cents: number; approximate: boolean };
  /** Cuándo se calculó (ISO). */
  at: string;
}

/** Lo que cuenta la parte nativa (DevicePlugin.java). */
export interface DeviceState {
  lang: Lang;
  lock: {
    enabled: boolean;
    delaySeconds: number;
    /** El móvil tiene PIN, patrón o contraseña. Sin eso no se puede activar. */
    hasScreenLock: boolean;
  };
  widget: {
    /** Hay al menos un widget de resumen puesto. */
    installed: boolean;
    showAmounts: boolean;
    /** Huella de la cuenta que lo llenó, o vacío. */
    account: string;
  };
}

export interface SummaryTexts {
  spentLabel: string;
  spent: string;
  balanceLabel: string;
  balance: string;
  date: string;
}

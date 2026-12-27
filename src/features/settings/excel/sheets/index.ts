import type { SheetDef, TableName } from "../sheet";
import { assets, cards, dividends, operations, priceAlerts, wallets } from "./investments";
import { budgets, categories, rules, splitShares, splits, tags } from "./labels";
import { accounts, movements, settlements, transfers } from "./money";
import { contributions, goals, properties, recurring, valuations } from "./plans";

/**
 * Las hojas del Excel, en su orden. Es la única lista: para añadir una, se declara con `defineSheet` y se
 * pone aquí. Una tabla nueva de la persona tiene que estar en una hoja (`tables`) o en `EXCLUDED_TABLES`:
 * si no, falla `sheets.test.ts`.
 */
export const SHEETS: readonly SheetDef[] = [
  movements,
  accounts,
  transfers,
  settlements,
  recurring,
  goals,
  contributions,
  properties,
  valuations,
  assets,
  operations,
  dividends,
  priceAlerts,
  wallets,
  splits,
  splitShares,
  budgets,
  categories,
  tags,
  rules,
  cards,
];

/** Las que no salen en el Excel, y por qué. */
export const EXCLUDED_TABLES: Partial<Record<TableName, string>> = {
  receipts: "El texto leído y el enlace a la foto van en la copia en JSON; el movimiento de cada ticket ya sale en su hoja.",
  accountInvites: "Enlaces de invitación pendientes: solo se guarda el hash de su código.",
  pushDevices: "Dispositivos con avisos: son direcciones de envío y claves.",
  connections: "Llevan claves cifradas. En la copia en JSON sale que existen; lo que han traído ya sale en Operaciones y Dividendos.",
  connectionStates: "Estado interno de la lectura de los brókers.",
  captureDevices: "Móviles que apuntan pagos: en la copia en JSON salen sin su código.",
  capturedPayments: "Los confirmados ya salen en Movimientos; la bandeja va en la copia en JSON.",
  assistantGrants: "Asistentes conectados: salen en la copia en JSON, sin sus claves.",
};

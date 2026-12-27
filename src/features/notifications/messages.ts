import type { TransactionKind } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { BUDGETS_PATH } from "@/features/transactions/paths";

/**
 * Textos de los avisos. Se ven con la pantalla bloqueada: nunca llevan importes, saldos ni totales.
 * Módulo puro: cada función devuelve el aviso en el idioma del dispositivo que lo recibe.
 */
export interface PushMessage {
  title: string;
  body: string;
  /** Pantalla que abre. */
  url: string;
  /** Dos avisos con la misma etiqueta no se acumulan: el nuevo sustituye al anterior. */
  tag: string;
  /** Segundos que vale si el dispositivo está apagado. Por defecto, un día. */
  ttl?: number;
}

export const DEFAULT_TTL = 24 * 60 * 60;

const longDate = (date: ISODate, options: Intl.DateTimeFormatOptions, lang: Lang) =>
  new Intl.DateTimeFormat(LOCALES[lang], { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

const list = (names: string[], lang: Lang) => new Intl.ListFormat(LOCALES[lang], { type: "conjunction" }).format(names);

export function chargesMessage(charges: { name: string; date: ISODate }[], today: ISODate, lang: Lang): PushMessage {
  const t = translator(lang);
  const isToday = charges.every((c) => c.date === today);
  const mixed = !isToday && charges.some((c) => c.date === today);
  const [first] = charges;
  const n = charges.length;
  const title =
    n === 1
      ? isToday
        ? t(`Hoy se cobra ${first.name}`, `${first.name} is charged today`)
        : t(`Mañana se cobra ${first.name}`, `${first.name} is charged tomorrow`)
      : mixed
        ? t(`${n} cargos entre hoy y mañana`, `${n} payments today and tomorrow`)
        : isToday
          ? t(`Hoy se cobran ${n} cargos`, `${n} payments are charged today`)
          : t(`Mañana se cobran ${n} cargos`, `${n} payments are charged tomorrow`);
  const body = n === 1 ? t("Comprueba que hay saldo en la cuenta.", "Check there’s enough money in the account.") : list(charges.map((c) => c.name), lang);
  return { title, body, url: routes.recurring, tag: "recurring" };
}

/** Recurrentes que hoy piden confirmación: tocarlo lleva a la agenda, donde se confirman o se saltan. */
export function confirmMessage(names: string[], lang: Lang): PushMessage {
  const t = translator(lang);
  const n = names.length;
  return {
    title: n === 1 ? t(`Confirma ${names[0]}`, `Confirm ${names[0]}`) : t(`Tienes ${n} recurrentes por confirmar`, `You have ${n} recurring items to confirm`),
    body: n === 1 ? t("Apúntalo cuando esté hecho o sáltatelo esta vez.", "Record it once it’s done, or skip it this time.") : list(names, lang),
    url: routes.agenda,
    tag: "recurring-confirm",
  };
}

export function budgetsMessage(over: string[], near: string[], lang: Lang): PushMessage {
  const t = translator(lang);
  const common = { url: BUDGETS_PATH, tag: "budgets" };
  if (over.length === 1 && near.length === 0) {
    return { ...common, title: t(`Te has pasado del presupuesto en ${over[0]}`, `You’ve gone over your ${over[0]} budget`), body: t("Mira en qué se ha ido y decide si lo ajustas.", "See where it went and decide whether to adjust it.") };
  }
  if (over.length === 0 && near.length === 1) {
    return { ...common, title: t(`Te queda poco presupuesto en ${near[0]}`, `Your ${near[0]} budget is almost used up`), body: t("Ya has gastado más del 85 % de lo previsto para este mes.", "You’ve already spent over 85% of what you planned for this month.") };
  }
  const parts = [
    ...(over.length > 0 ? [t(`Te has pasado en ${list(over, lang)}.`, `Over budget: ${list(over, lang)}.`)] : []),
    ...(near.length > 0 ? [t(`Te queda poco en ${list(near, lang)}.`, `Almost used up: ${list(near, lang)}.`)] : []),
  ];
  return { ...common, title: t("Revisa tus presupuestos", "Check your budgets"), body: parts.join(" ") };
}

export function summaryMessage(month: string, movements: number, lang: Lang): PushMessage {
  const t = translator(lang);
  const name = longDate(`${month}-01`, { month: "long" }, lang);
  return {
    title: t(`Tu resumen de ${name} está listo`, `Your ${name} summary is ready`),
    body:
      movements === 1
        ? t("Apuntaste 1 movimiento. Mira cómo ha ido el mes.", "You added 1 transaction. See how the month went.")
        : t(`Apuntaste ${movements} movimientos. Mira cómo ha ido el mes.`, `You added ${movements} transactions. See how the month went.`),
    url: `${routes.transactions}?mes=${month}`,
    tag: "summary",
  };
}

export function reminderMessage(since: ISODate, lang: Lang): PushMessage {
  const t = translator(lang);
  const day = longDate(since, { day: "numeric", month: "long" }, lang);
  return {
    title: t("¿Algún gasto por apuntar?", "Any expenses to add?"),
    body: t(`No has apuntado nada desde el ${day}. Se tarda menos de un minuto.`, `You haven’t added anything since ${day}. It takes less than a minute.`),
    url: `${routes.transactions}?nuevo=gasto`,
    tag: "reminder",
  };
}

/** Falta cerrar el día de ayer. `goals`: cuántas metas le esperan hoy. */
export function closeDayMessage(goals: 1 | 2, lang: Lang): PushMessage {
  const t = translator(lang);
  return {
    title: t("Cierra el día de ayer", "Close yesterday"),
    body: goals === 2 ? t("Tienes dos metas nuevas esperándote.", "Two new goals are waiting for you.") : t("Tienes una meta nueva esperándote.", "A new goal is waiting for you."),
    url: routes.app,
    tag: "daily",
  };
}

export function joinedMessage(who: string, account: { name: string; url: string }, lang: Lang): PushMessage {
  const t = translator(lang);
  return {
    title: t(`${who} se ha unido a «${account.name}»`, `${who} joined “${account.name}”`),
    body: t("Ya puede ver la cuenta y apuntar movimientos.", "They can now see the account and add transactions."),
    url: account.url,
    tag: `shared:${account.url}`,
  };
}

export function movementMessage(who: string, movement: { kind: TransactionKind; merchant: string | null }, account: { name: string; url: string }, lang: Lang): PushMessage {
  const t = translator(lang);
  const what = movement.kind === "income" ? t("un ingreso", "an income entry") : t("un gasto", "an expense");
  return {
    title: t(`${who} ha apuntado ${what}`, `${who} added ${what}`),
    body: movement.merchant ? t(`${movement.merchant}, en «${account.name}».`, `${movement.merchant}, in “${account.name}”.`) : t(`En «${account.name}».`, `In “${account.name}”.`),
    url: account.url,
    tag: `shared:${account.url}`,
  };
}

/** Alguien ha avisado desde el enlace de un gasto dividido. Una etiqueta por persona: que una no tape a otra. */
export function splitClaimMessage(who: string, title: string, tag: string, lang: Lang): PushMessage {
  const t = translator(lang);
  return {
    title: t(`${who} dice que ya ha pagado`, `${who} says they’ve paid`),
    body: t(`Su parte de «${title}». Confírmalo cuando te llegue.`, `Their share of “${title}”. Confirm it once you’ve received it.`),
    url: routes.splits,
    tag,
  };
}

export function testMessage(lang: Lang): PushMessage {
  const t = translator(lang);
  return { title: t("Los avisos funcionan", "Notifications are working"), body: t("Así los verás en este dispositivo.", "This is how you’ll see them on this device."), url: routes.settings, tag: "test" };
}

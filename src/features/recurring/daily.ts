import "server-only";
import { forEachUser } from "@/features/notifications/for-each-user";
import { kv } from "@/lib/db";
import { langFromLocale } from "@/lib/i18n";
import { withLang } from "@/server/i18n";
import { getUserSettings } from "@/server/settings";
import { catchUpRecurring } from "./service";
import { AUTO_USERS_KEY } from "./traces";

export interface RecurringReport {
  users: number;
  posted: number;
  /** Cuentas que se quedaron sin revisar, por tiempo o por un error: se ponen al día al abrir la aplicación. */
  pending: number;
}

/** Parte de la tarea diaria: apunta lo que toca a quien tiene recurrentes que se apuntan solos. */
export async function runRecurringTasks(budgetMs = 60_000): Promise<RecurringReport> {
  const users = await kv.smembers(AUTO_USERS_KEY);
  let posted = 0;
  const { pending } = await forEachUser(users, budgetMs, async (userId) => {
    const { locale } = await getUserSettings(userId);
    // El texto de la nota queda guardado: en el idioma de la persona, que aquí no hay petición que lo diga.
    posted += (await withLang(langFromLocale(locale), () => catchUpRecurring(userId))).posted.length;
  });
  return { users: users.length, posted, pending };
}

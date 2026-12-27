import "server-only";
import { tables } from "@/lib/db";
import { describeError } from "@/server/api";
import { RecurringSync } from "./recurring-sync";

async function hasAutomatic(userId: string): Promise<boolean> {
  try {
    return (await tables.recurring.all(userId)).some((row) => row.mode === "auto" && !row.pausedOn);
  } catch (error) {
    // La tarea diaria lo hará igual: la aplicación no puede depender de esto.
    console.error("[recurrentes] no se ha podido mirar si hay algo que apuntar:", describeError(error));
    return false;
  }
}

/** Solo quien tiene algo que se apunta solo pide la puesta al día al abrir la aplicación. */
export async function RecurringCatchUp({ userId }: { userId: string }) {
  return (await hasAutomatic(userId)) ? <RecurringSync /> : null;
}

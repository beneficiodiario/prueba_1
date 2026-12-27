import "server-only";
import type { AgendaSource } from "@/features/agenda/types";
import { tables } from "@/lib/db";
import { recurringEvents } from "./events";

export { recurringEvents };

export const recurringSource: AgendaSource = {
  id: "recurring",
  load: async (context) => recurringEvents(await tables.recurring.all(context.userId), context),
};

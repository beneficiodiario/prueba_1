import type { RecurringFrequency } from "@/lib/db/schema";
import type { Translate } from "@/lib/i18n";

/** «cada mes», «cada 2 semanas», «cada año». */
export function everyLabel({ unit, every }: RecurringFrequency, t: Translate): string {
  if (unit === "month" && every % 12 === 0) {
    const years = every / 12;
    return years === 1 ? t("cada año", "every year") : t(`cada ${years} años`, `every ${years} years`);
  }
  if (every === 1) return unit === "week" ? t("cada semana", "every week") : t("cada mes", "every month");
  return unit === "week" ? t(`cada ${every} semanas`, `every ${every} weeks`) : t(`cada ${every} meses`, `every ${every} months`);
}

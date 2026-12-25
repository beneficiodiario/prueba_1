import { Card } from "@/components/ui";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import { getI18n } from "@/server/i18n";
import type { BlockedProfile } from "../types";
import { UnblockButton } from "./profile-safety";

/** A quién ha bloqueado, en «Mi perfil». No sale nada si no ha bloqueado a nadie. */
export async function BlockedSection({ blocks }: { blocks: BlockedProfile[] }) {
  const { t, locale } = await getI18n();
  if (blocks.length === 0) return null;
  return (
    <section aria-labelledby="perfil-bloqueados" className="mt-9 flex flex-col gap-3">
      <h2 id="perfil-bloqueados" className="px-1 font-display text-lg font-bold tracking-tight text-fg">
        {t("Personas bloqueadas", "Blocked people")}
      </h2>
      <Card padding="none">
        <ul className="divide-y divide-line">
          {blocks.map((b) => (
            <li key={b.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block break-all font-medium text-fg">@{b.handle}</span>
                <span className="block text-sm text-fg-muted">
                  {t("Desde el", "Since")} {formatDate(dateInTimeZone(new Date(b.at)), "medium", locale)}
                </span>
              </span>
              <UnblockButton blockKey={b.key} handle={b.handle} size="sm" />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

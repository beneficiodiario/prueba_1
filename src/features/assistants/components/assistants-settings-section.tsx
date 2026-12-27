import { Bot } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Acceso a los asistentes conectados desde Ajustes. */
export async function AssistantsSettingsSection() {
  const { t } = await getI18n();
  return (
    <section aria-labelledby="ajustes-asistentes" className="flex flex-col gap-3">
      <h2 id="ajustes-asistentes" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Asistentes", "Assistants")}
      </h2>
      <ListGroup>
        <ListRow
          href={routes.assistants}
          leading={<IconTile icon={<Bot />} size="sm" />}
          title={t("Conectar Claude, ChatGPT y otros", "Connect Claude, ChatGPT and others")}
          subtitle={t("Pregúntales por tus datos y elige qué pueden ver", "Ask them about your records and choose what they can see")}
          chevron
        />
      </ListGroup>
    </section>
  );
}

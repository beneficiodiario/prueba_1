import { Wand2 } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Acceso a reglas y etiquetas desde Ajustes. */
export async function RulesSettingsSection() {
  const { t } = await getI18n();
  return (
    <section aria-labelledby="ajustes-reglas" className="flex flex-col gap-3">
      <h2 id="ajustes-reglas" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Movimientos", "Transactions")}
      </h2>
      <ListGroup>
        <ListRow
          href={routes.rules}
          leading={<IconTile icon={<Wand2 />} size="sm" />}
          title={t("Reglas y etiquetas", "Rules and tags")}
          subtitle={t("Que cada movimiento se ordene solo", "Have each transaction sort itself")}
          chevron
        />
      </ListGroup>
    </section>
  );
}

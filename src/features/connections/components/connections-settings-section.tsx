import { Cable } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { connectionsEnabled } from "../server/vault";

/** Acceso a las conexiones desde Ajustes. Sin la clave maestra no hay nada que enseñar. */
export async function ConnectionsSettingsSection() {
  if (!connectionsEnabled()) return null;
  const { t } = await getI18n();
  return (
    <section aria-labelledby="ajustes-conexiones" className="flex flex-col gap-3">
      <h2 id="ajustes-conexiones" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Inversiones", "Investments")}
      </h2>
      <ListGroup>
        <ListRow
          href={routes.connections}
          leading={<IconTile icon={<Cable />} size="sm" />}
          title={t("Conexiones", "Connections")}
          subtitle={t("Trae tus operaciones de brókers y exchanges", "Bring in your transactions from brokers and exchanges")}
          chevron
        />
      </ListGroup>
    </section>
  );
}

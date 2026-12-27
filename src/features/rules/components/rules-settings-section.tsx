import { Smartphone, Wand2 } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

/** Acceso desde Ajustes a reglas y etiquetas y a los pagos con el móvil. */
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
        <ListRow
          href={routes.phonePayments}
          leading={<IconTile icon={<Smartphone />} size="sm" />}
          title={t("Pagos con el móvil", "Phone payments")}
          subtitle={t("Trae lo que pagas con Google Wallet o Apple Pay", "Bring in what you pay with Google Wallet or Apple Pay")}
          chevron
        />
      </ListGroup>
    </section>
  );
}

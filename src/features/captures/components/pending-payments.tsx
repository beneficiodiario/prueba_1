import { Smartphone } from "lucide-react";
import { IconTile, ListGroup, ListRow } from "@/components/ui";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { countPending } from "../inbox";

/** Aviso en Movimientos cuando hay pagos del móvil por confirmar. Cuesta una orden y se pinta aparte. */
export async function PendingPayments({ userId }: { userId: string }) {
  const count = await countPending(userId);
  if (count === 0) return null;
  const { t } = await getI18n();
  return (
    <ListGroup className="mb-5">
      <ListRow
        href={routes.phonePayments}
        leading={<IconTile icon={<Smartphone />} size="sm" />}
        title={count === 1 ? t("1 pago por confirmar", "1 payment to confirm") : t(`${count} pagos por confirmar`, `${count} payments to confirm`)}
        subtitle={t("Han llegado de tu móvil", "They came from your phone")}
        chevron
      />
    </ListGroup>
  );
}

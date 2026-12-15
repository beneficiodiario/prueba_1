import type { ReactNode } from "react";
import { Link2Off } from "lucide-react";
import { EmptyState } from "@/components/ui";
import type { Translate } from "@/lib/i18n";
import type { InvitePreview } from "../sharing";
import { AccountTile } from "./account-tile";

/** Quién invita y a qué cuenta, con lo que se puede hacer debajo. Vale con y sin sesión. */
export function InviteCard({ preview, t, children }: { preview: InvitePreview; t: Translate; children: ReactNode }) {
  const { ownerName, account } = preview;
  return (
    <section className="mx-auto flex w-full max-w-md flex-col items-center px-4 py-10 text-center sm:py-16">
      <AccountTile account={account} />
      <h1 className="mt-5 max-w-full font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.035em] text-fg [overflow-wrap:anywhere] sm:text-[40px]">
        {ownerName
          ? t(`${ownerName} comparte «${account.name}» contigo`, `${ownerName} is sharing “${account.name}” with you`)
          : t(`Te invitan a la cuenta «${account.name}»`, `You're invited to the “${account.name}” account`)}
      </h1>
      <p className="mt-3 text-fg-muted">
        {t(
          "Veréis el mismo saldo y los mismos movimientos, y podréis añadir gastos e ingresos. Solo se comparte esta cuenta: lo demás de cada uno sigue siendo privado.",
          "You'll see the same balance and transactions, and you can both add expenses and income. Only this account is shared: everything else stays private.",
        )}
      </p>
      <div className="mt-8 flex w-full flex-col gap-2">{children}</div>
    </section>
  );
}

export function InviteGone({ t, action }: { t: Translate; action: ReactNode }) {
  return (
    <EmptyState
      icon={<Link2Off />}
      title={t("Este enlace ya no vale", "This link is no longer valid")}
      description={t("Puede haberse usado, caducado o anulado. Pide uno nuevo a quien te invitó.", "It may have been used, expired or cancelled. Ask the person who invited you for a new one.")}
      action={action}
      className="mx-auto max-w-md py-20"
    />
  );
}

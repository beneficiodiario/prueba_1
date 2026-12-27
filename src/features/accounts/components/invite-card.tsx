import type { ReactNode } from "react";
import { Link2Off } from "lucide-react";
import { EmptyState } from "@/components/ui";
import type { I18n, Translate } from "@/lib/i18n";
import { permissionText } from "../permissions";
import { formatShare } from "../shares";
import type { InvitePreview } from "../sharing";
import { AccountTile } from "./account-tile";

/** Quién invita, a qué cuenta y con qué permiso y parte, con lo que se puede hacer debajo. Vale con y sin sesión. */
export function InviteCard({ preview, i18n: { t, lang, locale }, children }: { preview: InvitePreview; i18n: I18n; children: ReactNode }) {
  const { ownerName, account, shareBps } = preview;
  const permission = permissionText(preview.permission);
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
          "Veréis el mismo saldo y los mismos movimientos. Solo se comparte esta cuenta: lo demás de cada uno sigue siendo privado.",
          "You'll see the same balance and transactions. Only this account is shared: everything else stays private.",
        )}
      </p>
      <dl className="mt-6 w-full divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface text-left shadow-e1">
        <div className="px-4 py-3">
          <dt className="text-sm text-fg-muted">{t("Tu permiso", "Your permission")}</dt>
          <dd>
            <span className="block font-semibold text-fg">{permission.label[lang]}</span>
            <span className="block text-sm text-fg-muted">{permission.hint[lang]}</span>
          </dd>
        </div>
        <div className="px-4 py-3">
          <dt className="text-sm text-fg-muted">{t("Tu parte de la cuenta", "Your share of the account")}</dt>
          <dd>
            <span className="block font-semibold text-fg">{shareBps ? formatShare(shareBps, locale) : t("Sin porcentaje", "No percentage")}</span>
            <span className="block text-sm text-fg-muted">
              {shareBps
                ? t("Es lo que te tocará de cada gasto. Podrás sumar tu parte del saldo en tu total, si quieres.", "That's what you'll owe of each expense. You can add your share of the balance to your total if you like.")
                : t("No se reparten los gastos y el saldo no suma en tu total.", "Expenses aren't split and the balance doesn't count towards your total.")}
            </span>
          </dd>
        </div>
      </dl>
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

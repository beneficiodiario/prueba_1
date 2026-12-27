"use client";

import { useState } from "react";
import { useAllows } from "@/components/host/host";
import Link from "@/components/host/link";
import { ArrowLeftRight, ChevronRight, Landmark, Plus, Users } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, EmptyState, PageHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { createTransferAction, saveAccountAction } from "../actions";
import { accountKind } from "../calc";
import type { AccountWithBalance } from "../service";
import type { SharedAccountSummary } from "../sharing";
import { AccountSheet } from "./account-sheet";
import { AccountTile } from "./account-tile";
import { PartLine } from "./part-line";
import { SharedAccountsList } from "./shared-accounts-list";
import { TransferSheet } from "./transfer-sheet";

export interface AccountsViewProps {
  accounts: AccountWithBalance[];
  totalCents: number;
  approximate: boolean;
  baseCurrency: string;
  /** Ids de las cuentas propias que ya ve alguien más. */
  sharedIds: string[];
  /** Cuentas de otras personas a las que se ha unido. En el total solo entra su parte de las que haya elegido. */
  shared: SharedAccountSummary[];
}

export function AccountsView({ accounts, totalCents, approximate, baseCurrency, sharedIds, shared }: AccountsViewProps) {
  const { t, locale, lang } = useI18n();
  const [sheet, setSheet] = useState<{ open: "account" | "transfer" | null; key: number }>({ open: null, key: 0 });
  const allows = useAllows();
  const show = (open: "account" | "transfer") => allows(open === "account" ? saveAccountAction : createTransferAction) && setSheet((s) => ({ open, key: s.key + 1 }));
  const close = () => setSheet((s) => ({ ...s, open: null }));
  const joined = shared.filter((a) => a.inTotal).length;
  const totalNotes = [
    accounts.some((a) => a.shares) && t("De las cuentas con porcentajes solo cuenta tu parte.", "For accounts with percentages, only your share counts."),
    joined > 0 && t("Incluye tu parte de las compartidas contigo que has elegido.", "Includes your share of the accounts shared with you that you've chosen."),
    approximate && t("Falta algún tipo de cambio: el total es aproximado.", "An exchange rate is missing, so the total is approximate."),
  ].filter((note) => note !== false);

  return (
    <>
      <PageHeader
        title={t("Cuentas", "Accounts")}
        subtitle={t("Cuánto tienes en cada sitio: banco, ahorro, efectivo o tarjeta", "How much you have in each place: bank, savings, cash or card")}
        actions={
          accounts.length > 0 ? (
            <>
              {accounts.length > 1 && (
                <Button size="sm" variant="secondary" leftIcon={<ArrowLeftRight />} onClick={() => show("transfer")}>
                  {t("Traspaso", "Transfer")}
                </Button>
              )}
              <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => show("account")}>
                {t("Nueva", "New")}
              </Button>
            </>
          ) : undefined
        }
      />

      {accounts.length + joined > 0 && (
        <Card variant="brand" radius="blob" className="mb-5">
          <p className="text-[15px] font-medium text-white/95">{t("Total en tus cuentas", "Total across your accounts")}</p>
          <p className="money mt-1 text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight [overflow-wrap:anywhere]">
            {formatMoney(totalCents, baseCurrency, { locale })}
          </p>
          {totalNotes.map((note) => (
            <p key={note} className="mt-1 text-[13px] text-white/95">
              {note}
            </p>
          ))}
        </Card>
      )}

      {accounts.length === 0 ? (
        <EmptyState
          icon={<Landmark />}
          title={t("Sin cuentas todavía", "No accounts yet")}
          description={t("Crea una por cada sitio donde tengas dinero y di de cuál sale cada gasto. El saldo se actualiza solo.", "Create one for each place you keep money and choose which one each expense comes from. The balance updates itself.")}
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => show("account")}>
              {t("Crear la primera", "Create your first")}
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label={t("Tus cuentas", "Your accounts")}>
          {accounts.map((account) => (
            <li key={account.id} className="min-w-0">
              <Link href={`${routes.accounts}/${encodeURIComponent(account.id)}`} className="block h-full">
                <Card interactive padding="sm" className="flex h-full items-center gap-3">
                  <AccountTile account={account} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-3 break-words font-semibold leading-snug text-fg">{account.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
                      <span>
                        {accountKind(account.kind).label[lang]}
                        {account.upcomingCents !== 0 &&
                          ` · ${t("previsto", "upcoming")} ${formatMoney(account.upcomingCents, account.currency, { locale, signed: true })}`}
                      </span>
                      {account.isDefault && <Badge size="sm">{t("Principal", "Main")}</Badge>}
                      {sharedIds.includes(account.id) && <Users aria-label={t("Compartida", "Shared")} className="size-4 shrink-0 text-brand-fg" />}
                    </span>
                    {account.shares && (
                      <span className="mt-0.5 block text-sm text-fg-muted">
                        <PartLine cents={account.partCents} currency={account.currency} />
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "money shrink-0 text-right text-lg font-bold",
                      account.balanceCents < 0 ? "text-danger-fg" : "text-fg",
                    )}
                  >
                    {formatMoney(account.balanceCents, account.currency, { locale })}
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle max-[359px]:hidden" />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <SharedAccountsList accounts={shared} className="mt-8" />

      <AccountSheet
        key={`account-${sheet.key}`}
        open={sheet.open === "account"}
        onClose={close}
        account={null}
        baseCurrency={baseCurrency}
        count={accounts.length}
      />
      <TransferSheet key={`transfer-${sheet.key}`} open={sheet.open === "transfer"} onClose={close} accounts={accounts} />
    </>
  );
}

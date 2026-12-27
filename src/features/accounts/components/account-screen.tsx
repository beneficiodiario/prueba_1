"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Pencil, Plus, Users } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, ConfirmDialog, PageHeader, buttonClasses, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { deleteTransferAction } from "../actions";
import { accountKind, type AccountOption } from "../calc";
import type { LedgerRow } from "../ledger-rows";
import type { AccountWithBalance } from "../service";
import { OWNER } from "../shares";
import type { AccountSharing } from "../sharing";
import type { BalanceView } from "../sharing-balance";
import { AccountSheet } from "./account-sheet";
import { BalanceCard } from "./balance-card";
import { Ledger } from "./ledger";
import { PartLine } from "./part-line";
import { ShareSheet } from "./share-sheet";
import { TransferSheet } from "./transfer-sheet";

export interface AccountScreenProps {
  account: AccountWithBalance;
  /** Todas las cuentas (para los traspasos). */
  accounts: AccountOption[];
  baseCurrency: string;
  rows: LedgerRow[];
  total: number;
  sharing: AccountSharing;
  canInvite: boolean;
  /** Quién debe a quién; null si la cuenta no se reparte. */
  balance: BalanceView | null;
}

export function AccountScreen({ account, accounts, baseCurrency, rows, total, sharing, canInvite, balance }: AccountScreenProps) {
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const [sheet, setSheet] = useState<{ open: "account" | "transfer" | "share" | null; key: number }>({ open: null, key: 0 });
  const [removing, setRemoving] = useState<LedgerRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const show = (open: "account" | "transfer" | "share") => setSheet((s) => ({ open, key: s.key + 1 }));
  const close = () => setSheet((s) => ({ ...s, open: null }));
  const ownBps = account.shares?.find((s) => s.id === OWNER)?.bps ?? 0;

  async function removeTransfer() {
    if (!removing) return;
    setDeleting(true);
    const result = await deleteTransferAction(removing.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRemoving(null);
    toast.success(t("Traspaso eliminado", "Transfer deleted"));
    router.refresh();
  }

  return (
    <>
      <PageHeader
        back={{ href: routes.accounts, label: t("Cuentas", "Accounts") }}
        title={account.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {accountKind(account.kind).label[lang]} · {account.currency}
            {account.isDefault && <Badge size="sm">{t("Principal", "Main")}</Badge>}
            {sharing.members.length > 0 && (
              <Badge size="sm" tone="brand" icon={<Users />}>
                {t("Compartida", "Shared")}
              </Badge>
            )}
          </span>
        }
        actions={
          <>
            <Button size="sm" variant="secondary" leftIcon={<Users />} onClick={() => show("share")}>
              {t("Compartir", "Share")}
            </Button>
            {accounts.length > 1 && (
              <Button size="sm" variant="secondary" leftIcon={<ArrowLeftRight />} onClick={() => show("transfer")}>
                {t("Traspaso", "Transfer")}
              </Button>
            )}
            <Button size="sm" variant="secondary" leftIcon={<Pencil />} onClick={() => show("account")}>
              {t("Editar", "Edit")}
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <Card className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-fg-muted">{t("Saldo hoy", "Balance today")}</p>
            <p
              className={cn(
                "money text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight [overflow-wrap:anywhere]",
                account.balanceCents < 0 ? "text-danger-fg" : "text-fg",
              )}
            >
              {formatMoney(account.balanceCents, account.currency, { locale })}
            </p>
            {account.shares && (
              <p className="font-medium text-fg">
                <PartLine bps={ownBps} cents={account.partCents} currency={account.currency} />
              </p>
            )}
            {account.upcomingCents !== 0 && (
              <p className="text-sm text-fg-muted">
                {t("Con lo previsto", "Including upcoming")}: {formatMoney(account.balanceCents + account.upcomingCents, account.currency, { locale })}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`${routes.transactions}?cuenta=${encodeURIComponent(account.id)}`} className={buttonClasses({ variant: "soft", size: "sm" })}>
              {t("Ver resumen", "View summary")}
            </Link>
            <Link
              href={`${routes.transactions}?cuenta=${encodeURIComponent(account.id)}&nuevo=gasto`}
              className={buttonClasses({ size: "sm" })}
            >
              <Plus aria-hidden className="size-4" strokeWidth={2.6} />
              {t("Movimiento", "Transaction")}
            </Link>
          </div>
        </Card>

        {balance && (
          <BalanceCard
            id={account.id}
            balance={balance}
            people={[
              { id: OWNER, name: t("Tú", "You"), bps: ownBps },
              ...sharing.members.map((m) => ({ id: m.id, name: m.name, bps: m.shareBps ?? 0 })),
            ]}
            selfId={OWNER}
            currency={account.currency}
            canSetSince
          />
        )}

        <Ledger
          rows={rows}
          total={total}
          currency={account.currency}
          emptyText={t("Los gastos, ingresos y traspasos que asocies a esta cuenta aparecerán aquí.", "Expenses, income and transfers linked to this account will show up here.")}
          transactionHref={(id) => `${routes.transactions}?editar=${encodeURIComponent(id)}`}
          onRemoveTransfer={setRemoving}
          moreHint={t("El resto está en Movimientos.", "The rest are in Transactions.")}
        />
      </div>

      <AccountSheet
        key={`account-${sheet.key}`}
        open={sheet.open === "account"}
        onClose={close}
        account={account}
        baseCurrency={baseCurrency}
        count={accounts.length}
        sharedWith={sharing.members.length}
        onDeleted={() => router.replace(routes.accounts)}
      />
      <TransferSheet
        key={`transfer-${sheet.key}`}
        open={sheet.open === "transfer"}
        onClose={close}
        accounts={accounts}
        fromId={account.id}
      />
      <ShareSheet
        key={`share-${sheet.key}`}
        open={sheet.open === "share"}
        onClose={close}
        account={account}
        sharing={sharing}
        canInvite={canInvite}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={removeTransfer}
        loading={deleting}
        title={t("¿Eliminar este traspaso?", "Delete this transfer?")}
        description={t("El saldo de las dos cuentas volverá a como estaba.", "Both account balances will go back to what they were.")}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Flag, LogOut, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, ConfirmDialog, PageHeader, Switch, toast } from "@/components/ui";
import { ReportSheet } from "@/features/profile/components/profile-safety";
import { TransactionFormSheet } from "@/features/transactions/components";
import type { TransactionDTO } from "@/features/transactions/types";
import type { Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { TransactionKind } from "@/lib/db/schema";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { LedgerRow } from "../ledger-rows";
import { canAdd, canChange, permissionText } from "../permissions";
import type { SharedAccountSummary } from "../sharing";
import { leaveSharedAccountAction, setInTotalAction } from "../sharing-actions";
import type { BalanceView } from "../sharing-balance";
import { BalanceCard, type BalancePerson } from "./balance-card";
import { Ledger } from "./ledger";
import { PartLine } from "./part-line";
import { TransactionDetailSheet } from "./transaction-detail-sheet";

export interface SharedAccountScreenProps {
  account: SharedAccountSummary;
  /** Con quién se comparte, ya redactado. */
  sharedWith: string;
  /** Titular y personas unidas, con su porcentaje. */
  people: BalancePerson[];
  /** Quién debe a quién; null si la cuenta no se reparte. */
  balance: BalanceView | null;
  rows: LedgerRow[];
  total: number;
  /** Movimientos de las filas, para verlos o editarlos. */
  transactions: TransactionDTO[];
  categories: Category[];
}

interface FormState {
  open: boolean;
  kind: TransactionKind;
  transaction: TransactionDTO | null;
}

/** Cuenta de otra persona a la que se ha unido: saldo, extracto y lo que su permiso le deje hacer. */
export function SharedAccountScreen({ account, sharedWith, people, balance, rows, total, transactions, categories }: SharedAccountScreenProps) {
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState<FormState>({ open: false, kind: "expense", transaction: null });
  const [viewing, setViewing] = useState<{ open: boolean; transaction: TransactionDTO | null }>({ open: false, transaction: null });
  const [savingTotal, setSavingTotal] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [reporting, setReporting] = useState(false);
  const add = (kind: TransactionKind) => setForm({ open: true, kind, transaction: null });
  const money = (cents: number) => formatMoney(cents, account.currency, { locale });

  async function toggleInTotal(inTotal: boolean) {
    setSavingTotal(true);
    const result = await setInTotalAction(account.id, inTotal);
    setSavingTotal(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(inTotal ? t("Tu parte ya suma en tu total", "Your share now counts in your total") : t("Tu parte ya no suma en tu total", "Your share no longer counts in your total"));
    router.refresh();
  }

  async function leave() {
    setLeaving(true);
    const result = await leaveSharedAccountAction(account.id);
    setLeaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(t(`Has salido de «${account.name}»`, `You've left “${account.name}”`));
    router.replace(routes.accounts);
  }

  return (
    <>
      <PageHeader
        back={{ href: routes.accounts, label: t("Cuentas", "Accounts") }}
        title={account.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {sharedWith}
            <Badge size="sm" icon={canAdd(account.permission) ? undefined : <Eye />}>
              {permissionText(account.permission).label[lang]}
            </Badge>
          </span>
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
              {money(account.balanceCents)}
            </p>
            {account.shareBps !== null && account.partCents !== null && (
              <p className="font-medium text-fg">
                <PartLine bps={account.shareBps} cents={account.partCents} currency={account.currency} />
              </p>
            )}
            {account.upcomingCents !== 0 && (
              <p className="text-sm text-fg-muted">
                {t("Con lo previsto", "Including upcoming")}: {money(account.balanceCents + account.upcomingCents)}
              </p>
            )}
          </div>
          {canAdd(account.permission) && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => add("income")}>
                {t("Ingreso", "Income")}
              </Button>
              <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => add("expense")}>
                {t("Gasto", "Expense")}
              </Button>
            </div>
          )}
          {account.shareBps !== null && (
            <div className="flex w-full items-center justify-between gap-4 border-t border-line pt-4">
              <div className="min-w-0">
                <p id="sumar" className="text-[15px] font-medium text-fg">
                  {t("Sumar mi parte en mi total", "Count my share in my total")}
                </p>
                <p className="text-sm text-fg-muted">
                  {t("Solo cambia lo que ves tú. Puedes quitarlo cuando quieras.", "This only changes what you see. You can turn it off at any time.")}
                </p>
              </div>
              <Switch checked={account.inTotal} disabled={savingTotal} onCheckedChange={toggleInTotal} aria-labelledby="sumar" />
            </div>
          )}
        </Card>

        {balance && <BalanceCard id={account.id} balance={balance} people={people} selfId={account.id} currency={account.currency} />}

        <Ledger
          rows={rows}
          total={total}
          currency={account.currency}
          emptyText={t("Los gastos e ingresos que apuntéis aparecerán aquí.", "The expenses and income you both add will show up here.")}
          onTransaction={(id) => {
            const transaction = transactions.find((tx) => tx.id === id);
            if (!transaction) return;
            if (canChange(account.permission, account.id, transaction.createdBy)) setForm({ open: true, kind: transaction.kind, transaction });
            else setViewing({ open: true, transaction });
          }}
        />

        <div className="flex flex-wrap justify-center gap-x-2">
          <Button variant="ghost" size="sm" leftIcon={<Flag />} onClick={() => setReporting(true)}>
            {t("Denunciar a alguien", "Report someone")}
          </Button>
          <Button variant="ghost-danger" size="sm" leftIcon={<LogOut />} onClick={() => setLeaveOpen(true)}>
            {t("Salir de esta cuenta", "Leave this account")}
          </Button>
        </div>
      </div>

      <TransactionFormSheet
        open={form.open}
        onClose={() => setForm((s) => ({ ...s, open: false }))}
        transaction={form.transaction}
        defaultKind={form.kind}
        categories={categories}
        baseCurrency={account.currency}
        sharedAccountId={account.id}
      />
      <TransactionDetailSheet
        open={viewing.open}
        onClose={() => setViewing((s) => ({ ...s, open: false }))}
        transaction={viewing.transaction}
        categories={categories}
        author={rows.find((row) => row.id === viewing.transaction?.id)?.author ?? null}
      />
      <ReportSheet open={reporting} onClose={() => setReporting(false)} target={{ kind: "account", id: account.id }} signedIn />
      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onConfirm={leave}
        loading={leaving}
        title={t("¿Salir de esta cuenta?", "Leave this account?")}
        description={t(
          account.shareBps
            ? "Dejarás de verla. Lo que hayas apuntado se queda, y si te deben algo o debes tú, seguirá en el balance de los demás. Para volver necesitarás otra invitación."
            : "Dejarás de verla. Lo que hayas apuntado se queda, y para volver necesitarás otra invitación.",
          account.shareBps
            ? "You'll lose access. Anything you've added stays, and any debt to or from you stays in the others' balance. You'll need a new invite to come back."
            : "You'll lose access. Anything you've added stays, and you'll need a new invite to come back.",
        )}
        confirmLabel={t("Salir", "Leave")}
        tone="danger"
      />
    </>
  );
}

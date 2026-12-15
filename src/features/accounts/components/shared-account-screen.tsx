"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, ConfirmDialog, PageHeader, toast } from "@/components/ui";
import { TransactionFormSheet } from "@/features/transactions/components";
import type { TransactionDTO } from "@/features/transactions/types";
import type { Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { TransactionKind } from "@/lib/db/schema";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { LedgerRow } from "../ledger-rows";
import type { SharedAccountSummary } from "../sharing";
import { leaveSharedAccountAction } from "../sharing-actions";
import { Ledger } from "./ledger";

export interface SharedAccountScreenProps {
  account: SharedAccountSummary;
  /** Con quién se comparte, ya redactado. */
  people: string;
  rows: LedgerRow[];
  total: number;
  /** Movimientos de las filas, para editarlos. */
  transactions: TransactionDTO[];
  categories: Category[];
}

interface FormState {
  open: boolean;
  kind: TransactionKind;
  transaction: TransactionDTO | null;
}

/** Cuenta de otra persona a la que se ha unido: saldo, extracto y apuntar movimientos. */
export function SharedAccountScreen({ account, people, rows, total, transactions, categories }: SharedAccountScreenProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState<FormState>({ open: false, kind: "expense", transaction: null });
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const add = (kind: TransactionKind) => setForm({ open: true, kind, transaction: null });
  const money = (cents: number) => formatMoney(cents, account.currency, { locale });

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
      <PageHeader back={{ href: routes.accounts, label: t("Cuentas", "Accounts") }} title={account.name} subtitle={people} />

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
            {account.upcomingCents !== 0 && (
              <p className="text-sm text-fg-muted">
                {t("Con lo previsto", "Including upcoming")}: {money(account.balanceCents + account.upcomingCents)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => add("income")}>
              {t("Ingreso", "Income")}
            </Button>
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => add("expense")}>
              {t("Gasto", "Expense")}
            </Button>
          </div>
        </Card>

        <Ledger
          rows={rows}
          total={total}
          currency={account.currency}
          emptyText={t("Los gastos e ingresos que apuntéis aparecerán aquí.", "The expenses and income you both add will show up here.")}
          onTransaction={(id) => {
            const transaction = transactions.find((tx) => tx.id === id);
            if (transaction) setForm({ open: true, kind: transaction.kind, transaction });
          }}
        />

        <Button
          variant="ghost"
          size="sm"
          leftIcon={<LogOut />}
          onClick={() => setLeaveOpen(true)}
          className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
        >
          {t("Salir de esta cuenta", "Leave this account")}
        </Button>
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
      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onConfirm={leave}
        loading={leaving}
        title={t("¿Salir de esta cuenta?", "Leave this account?")}
        description={t(
          "Dejarás de verla. Lo que hayas apuntado se queda, y para volver necesitarás otra invitación.",
          "You'll lose access. Anything you've added stays, and you'll need a new invite to come back.",
        )}
        confirmLabel={t("Salir", "Leave")}
        tone="danger"
      />
    </>
  );
}

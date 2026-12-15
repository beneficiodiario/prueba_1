"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Pencil, Plus, ReceiptText, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { CategoryIcon } from "@/components/category-icon";
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconTile, PageHeader, buttonClasses, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { deleteTransferAction } from "../actions";
import { accountKind, type AccountOption } from "../calc";
import type { AccountWithBalance } from "../service";
import { AccountSheet } from "./account-sheet";
import { TransferSheet } from "./transfer-sheet";

/** Apunte del extracto ya listo para pintar (lo prepara la página). */
export interface LedgerRow {
  id: string;
  type: "transaction" | "transfer";
  date: string;
  title: string;
  subtitle: string | null;
  /** Icono y color de la categoría (solo movimientos). */
  category: { icon: string; color: string } | null;
  deltaCents: number;
  balanceCents: number;
  upcoming: boolean;
}

export interface AccountScreenProps {
  account: AccountWithBalance;
  /** Todas las cuentas (para los traspasos). */
  accounts: AccountOption[];
  baseCurrency: string;
  rows: LedgerRow[];
  total: number;
}

export function AccountScreen({ account, accounts, baseCurrency, rows, total }: AccountScreenProps) {
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const [sheet, setSheet] = useState<{ open: "account" | "transfer" | null; key: number }>({ open: null, key: 0 });
  const [removing, setRemoving] = useState<LedgerRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const show = (open: "account" | "transfer") => setSheet((s) => ({ open, key: s.key + 1 }));
  const close = () => setSheet((s) => ({ ...s, open: null }));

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
          <span className="inline-flex items-center gap-2">
            {accountKind(account.kind).label[lang]} · {account.currency}
            {account.isDefault && <Badge size="sm">{t("Principal", "Main")}</Badge>}
          </span>
        }
        actions={
          <>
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

        <section aria-labelledby="extracto" className="flex flex-col gap-3">
          <h2 id="extracto" className="px-1 text-xl font-bold">
            {t("Extracto", "Statement")}
          </h2>
          {rows.length === 0 ? (
            <EmptyState
              icon={<ReceiptText />}
              title={t("Sin apuntes", "No entries")}
              description={t("Los gastos, ingresos y traspasos que asocies a esta cuenta aparecerán aquí.", "Expenses, income and transfers linked to this account will show up here.")}
              className="rounded-card border border-dashed border-line-strong"
            />
          ) : (
            <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
              {rows.map((row) => (
                <li key={row.id}>
                  <LedgerLine row={row} currency={account.currency} onRemove={() => setRemoving(row)} />
                </li>
              ))}
            </ul>
          )}
          {total > rows.length && (
            <p className="text-center text-xs text-fg-subtle">
              {t(
                `Ves los ${rows.length} apuntes más recientes de ${total}. El resto está en Movimientos.`,
                `Showing the latest ${rows.length} entries of ${total}. The rest are in Transactions.`,
              )}
            </p>
          )}
        </section>
      </div>

      <AccountSheet
        key={`account-${sheet.key}`}
        open={sheet.open === "account"}
        onClose={close}
        account={account}
        baseCurrency={baseCurrency}
        count={accounts.length}
        onDeleted={() => router.replace(routes.accounts)}
      />
      <TransferSheet
        key={`transfer-${sheet.key}`}
        open={sheet.open === "transfer"}
        onClose={close}
        accounts={accounts}
        fromId={account.id}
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

function LedgerLine({ row, currency, onRemove }: { row: LedgerRow; currency: string; onRemove: () => void }) {
  const { t, locale } = useI18n();
  const content = (
    <>
      {row.category ? (
        <IconTile icon={<CategoryIcon name={row.category.icon} />} color={row.category.color} />
      ) : (
        <IconTile icon={<ArrowLeftRight />} color="var(--info)" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{row.title}</span>
        <span className="mt-0.5 block truncate text-sm text-fg-muted">
          {[formatDate(row.date, "medium", locale), row.upcoming ? t("previsto", "upcoming") : null, row.subtitle].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={cn("money block text-[15px] font-semibold", row.deltaCents > 0 ? "text-success-fg" : "text-fg")}>
          {formatMoney(row.deltaCents, currency, { locale, signed: true })}
        </span>
        <span className="money block text-xs text-fg-subtle">
          <span className="sr-only">{t("Saldo", "Balance")}: </span>
          {formatMoney(row.balanceCents, currency, { locale })}
        </span>
      </span>
    </>
  );
  const classes = "flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left";
  if (row.type === "transaction") {
    return (
      <Link
        href={`${routes.transactions}?editar=${encodeURIComponent(row.id)}`}
        className={cn(classes, "transition-colors duration-200 hover:bg-surface-sunken/70 focus-visible:-outline-offset-2")}
      >
        {content}
      </Link>
    );
  }
  return (
    <div className={cn(classes, "pr-2")}>
      {content}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${t("Eliminar traspaso", "Delete transfer")}: ${row.title}`}
        className="grid size-11 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-danger/10 hover:text-danger-fg"
      >
        <Trash2 aria-hidden className="size-4" />
      </button>
    </div>
  );
}

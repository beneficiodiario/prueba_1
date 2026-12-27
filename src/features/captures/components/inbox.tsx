"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Inbox as InboxIcon, Mic } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Checkbox, EmptyState, Money, Sheet, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import { TagLine } from "@/features/rules/components/tag-dot";
import { tagsOf, type TagOption } from "@/features/rules/types";
import { CategoryPicker } from "@/features/transactions/components/category-picker";
import { CategoryTile } from "@/features/transactions/components/category-tile";
import { TransactionFormSheet } from "@/features/transactions/components/transaction-form-sheet";
import type { TransactionDTO } from "@/features/transactions/types";
import { categoryName, findCategory, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import type { ActionResult } from "@/lib/result";
import { confirmPaymentsAction, discardPaymentsAction, restorePaymentsAction } from "../actions";
import { proposedMovement, type PendingPayment } from "../types";

export interface InboxProps {
  payments: PendingPayment[];
  categories: Category[];
  accounts: AccountOption[];
  tags: TagOption[];
  baseCurrency: string;
}

/** Pagos por confirmar: se marcan varios y se confirman o descartan de una vez, o se abre uno para corregirlo. */
export function Inbox({ payments, categories, accounts, tags, baseCurrency }: InboxProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<Record<string, string>>({});
  // La fila se conserva al cerrar: la hoja se va con su contenido puesto.
  const [picking, setPicking] = useState<{ open: boolean; payment: PendingPayment | null }>({ open: false, payment: null });
  const [fixing, setFixing] = useState<{ open: boolean; payment: PendingPayment | null }>({ open: false, payment: null });
  const [action, setAction] = useState<"confirm" | "discard" | null>(null);
  const [pending, startTransition] = useTransition();

  // Lo que ya parece apuntado no se marca solo.
  const isSelected = (p: PendingPayment) => marks[p.id] ?? p.repeatedOn === null;
  const categoryOf = (p: PendingPayment) => chosen[p.id] ?? p.categoryId;
  const selected = payments.filter(isSelected);
  const mark = (rows: readonly PendingPayment[], value: boolean) => setMarks((prev) => ({ ...prev, ...Object.fromEntries(rows.map((p) => [p.id, value])) }));

  const offline = () => t("No sabemos si se ha guardado. Comprueba tu conexión y vuelve a intentarlo: no se duplicará nada.", "We can't tell whether it was saved. Check your connection and try again: nothing will be duplicated.");

  function run(kind: "confirm" | "discard", work: () => Promise<void>) {
    setAction(kind);
    startTransition(async () => {
      try {
        await work();
      } catch {
        toast.error(offline());
      }
      router.refresh();
    });
  }

  const confirm = () =>
    run("confirm", async () => {
      const result = await confirmPaymentsAction(selected.map((p) => ({ id: p.id, notices: p.notices, data: proposedMovement(p, categoryOf(p)) })));
      if (!result.ok) toast.error(result.error);
      else toast.success(result.data.length === 1 ? t("Gasto apuntado", "Expense added") : t(`${result.data.length} gastos apuntados`, `${result.data.length} expenses added`));
    });

  const discard = () =>
    run("discard", async () => {
      const ids = selected.map((p) => p.id);
      const result = await discardPaymentsAction(ids);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.data === 1 ? t("Pago descartado", "Payment discarded") : t(`${result.data} pagos descartados`, `${result.data} payments discarded`), {
        duration: 7000,
        action: {
          label: t("Deshacer", "Undo"),
          onClick: () =>
            void restorePaymentsAction(ids)
              .then((restored) => {
                if (!restored.ok) toast.error(restored.error);
                router.refresh();
              })
              .catch(() => toast.error(offline())),
        },
      });
    });

  async function saveFixed({ id, notices }: PendingPayment, data: unknown): Promise<ActionResult<TransactionDTO>> {
    const result = await confirmPaymentsAction([{ id, notices, data }]);
    return result.ok ? { ...result, data: result.data[0] } : result;
  }

  if (payments.length === 0) {
    return (
      <EmptyState
        icon={<InboxIcon />}
        title={t("Nada por confirmar", "Nothing to confirm")}
        description={t("El próximo pago que hagas con el móvil aparecerá aquí.", "The next payment you make with your phone will show up here.")}
        className="rounded-card border border-dashed border-line-strong"
      />
    );
  }

  const picked = picking.payment;
  const fixed = fixing.payment;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-11 items-center justify-between gap-3 px-1">
        <p className="text-sm text-fg-muted">
          {payments.length === 1 ? t("1 pago. Toca para corregirlo.", "1 payment. Tap it to edit.") : t(`${payments.length} pagos. Toca uno para corregirlo.`, `${payments.length} payments. Tap one to edit it.`)}
        </p>
        <Button variant="ghost" size="sm" className="-mr-2 shrink-0" disabled={pending} onClick={() => mark(payments, selected.length === 0)}>
          {selected.length === 0 ? t("Marcar todos", "Tick all") : t("Desmarcar todos", "Untick all")}
        </Button>
      </div>

      <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
        {payments.map((payment) => (
          <PaymentRow
            key={payment.id}
            payment={payment}
            selected={isSelected(payment)}
            category={findCategory(categoryOf(payment), categories, "expense")}
            suggestedBy={chosen[payment.id] ? null : payment.suggestedBy}
            tags={tagsOf(payment.tagIds, tags)}
            disabled={pending}
            onMark={(value) => mark([payment], value)}
            onCategory={() => setPicking({ open: true, payment })}
            onEdit={() => setFixing({ open: true, payment })}
          />
        ))}
      </ul>

      {/* En móvil, fija por encima de la barra de pestañas, como al importar. */}
      <div className="glass sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+52px)] z-10 -mx-2 flex gap-2 rounded-[26px] p-2 shadow-e3 lg:bottom-4 lg:mx-0">
        <Button variant="secondary" size="lg" loading={pending && action === "discard"} disabled={selected.length === 0 || pending} onClick={discard}>
          {t("Descartar", "Discard")}
        </Button>
        <Button size="lg" className="min-w-0 flex-1" leftIcon={<Check aria-hidden />} loading={pending && action === "confirm"} disabled={selected.length === 0 || pending} onClick={confirm}>
          {t("Confirmar", "Confirm")}
          {selected.length > 0 && ` ${selected.length}`}
        </Button>
      </div>

      <Sheet open={picking.open} onClose={() => setPicking((s) => ({ ...s, open: false }))} title={picked?.merchant ?? t("Categoría", "Category")}>
        {picked && (
          <CategoryPicker
            categories={categories.filter((c) => c.kind === "expense")}
            value={categoryOf(picked)}
            onChange={(id) => {
              setChosen((prev) => ({ ...prev, [picked.id]: id }));
              setPicking((s) => ({ ...s, open: false }));
            }}
            manageHref={null}
          />
        )}
      </Sheet>
      <TransactionFormSheet
        open={fixing.open}
        onClose={() => setFixing((s) => ({ ...s, open: false }))}
        draft={fixed && { values: proposedMovement(fixed, categoryOf(fixed)), save: (data) => saveFixed(fixed, data) }}
        categories={categories}
        accounts={accounts}
        tags={tags}
        baseCurrency={baseCurrency}
      />
    </div>
  );
}

interface PaymentRowProps {
  payment: PendingPayment;
  selected: boolean;
  category: Category;
  suggestedBy: PendingPayment["suggestedBy"];
  tags: TagOption[];
  disabled: boolean;
  onMark: (value: boolean) => void;
  onCategory: () => void;
  onEdit: () => void;
}

function PaymentRow({ payment, selected, category, suggestedBy, tags, disabled, onMark, onCategory, onEdit }: PaymentRowProps) {
  const { t, locale, lang } = useI18n();
  const name = categoryName(category, lang);
  const title = payment.merchant ?? t("Sin comercio", "No merchant");
  const when = `${formatDate(payment.date, "short", locale)}, ${payment.time}`;
  return (
    <li className={cn("flex items-center gap-3 px-4 py-1 transition-opacity duration-150", !selected && "bg-surface-sunken/40")}>
      <Checkbox checked={selected} disabled={disabled} onCheckedChange={onMark} aria-label={`${t("Marcar", "Tick")} ${title}, ${when}`} className="-my-1 shrink-0" />
      <button
        type="button"
        disabled={disabled}
        onClick={onCategory}
        aria-label={t(`Cambiar categoría de ${title}: ${name}`, `Change category of ${title}: ${name}`)}
        className="shrink-0 rounded-[18px] transition-transform duration-150 ease-out-quart active:scale-[0.94]"
      >
        <CategoryTile category={category} />
      </button>
      <button type="button" disabled={disabled} onClick={onEdit} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl py-1.5 text-left">
        <span className="min-w-0 flex-1">
          <span className={cn("line-clamp-2 break-words text-[15px] font-medium leading-snug", selected ? "text-fg" : "text-fg-muted")}>{title}</span>
          <span className="block text-sm text-fg-muted">
            {when} · {name}
            {suggestedBy === "history" && ` (${t("sugerida", "suggested")})`}
            {suggestedBy === "rule" && ` (${t("por una regla", "from a rule")})`}
          </span>
          {tags.length > 0 && <TagLine tags={tags} className="mt-0.5" />}
          {payment.notices > 1 && (
            <span className="block text-sm text-warning-fg">
              {t(`Han llegado ${payment.notices} avisos seguidos. Si pagaste más de una vez, apunta los otros a mano.`, `${payment.notices} notices arrived in a row. If you paid more than once, add the others yourself.`)}
            </span>
          )}
          {(payment.repeatedOn || payment.source === "voice") && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {payment.source === "voice" && (
                <Badge size="sm" icon={<Mic aria-hidden />}>
                  {t("Por voz", "By voice")}
                </Badge>
              )}
              {payment.repeatedOn && (
                <Badge tone="warning" size="sm">
                  {t(`Ya apuntado el ${formatDate(payment.repeatedOn, "short", locale)}`, `Already added on ${formatDate(payment.repeatedOn, "short", locale)}`)}
                </Badge>
              )}
            </span>
          )}
        </span>
        <Money cents={-payment.amountCents} currency={payment.currency} signed className={cn("shrink-0 text-[15px] font-semibold", !selected && "text-fg-muted")} />
      </button>
    </li>
  );
}

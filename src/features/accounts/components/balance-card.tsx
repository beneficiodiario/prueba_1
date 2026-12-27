"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "@/components/host/navigation";
import { CalendarDays, Check, Undo2 } from "lucide-react";
import { useAction, useAllows } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Avatar, Button, Card, ConfirmDialog, Field, IconButton, Input, Sheet, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate, todayISO } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { formatShare, type Debt } from "../shares";
import { setBalanceSinceAction, settleDebtAction, undoSettlementAction } from "../sharing-actions";
import type { BalanceView } from "../sharing-balance";

export interface BalancePerson {
  id: string;
  name: string;
  bps: number;
}

export interface BalanceCardProps {
  /** Id de la cuenta para su titular; el de su acceso para quien se ha unido. */
  id: string;
  balance: BalanceView;
  /** Titular y personas de la cuenta, con su porcentaje. */
  people: BalancePerson[];
  /** Quién mira. */
  selfId: string;
  currency: string;
  /** Solo el titular elige desde cuándo cuentan los gastos. */
  canSetSince?: boolean;
}

/** Quién ha pagado de más y de menos en una cuenta con porcentajes, y con qué pagos se quedan en paz. */
export function BalanceCard({ id, balance, people, selfId, currency, canSetSince = false }: BalanceCardProps) {
  const settleDebt = useAction(settleDebtAction);
  const undoSettlement = useAction(undoSettlementAction);
  const allows = useAllows();
  const { t, locale } = useI18n();
  const router = useRouter();
  const [settling, setSettling] = useState<Debt | null>(null);
  const [sinceOpen, setSinceOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const money = (cents: number, signed = false) => formatMoney(cents, currency, { locale, signed });

  const known = new Map(people.map((p) => [p.id, p]));
  const gone = balance.people.filter((p) => !known.has(p.id));
  const nameOf = (personId: string) => {
    const person = known.get(personId);
    if (person) return person.name;
    const number = gone.length > 1 ? gone.findIndex((p) => p.id === personId) + 1 : 0;
    return `${t("Alguien que ya no está", "Someone who left")}${number > 0 ? ` (${number})` : ""}`;
  };

  const debtText = ({ fromId, toId, amountCents }: Debt) => {
    const amount = money(amountCents);
    if (fromId === selfId) return t(`Debes ${amount} a ${nameOf(toId)}`, `You owe ${nameOf(toId)} ${amount}`);
    if (toId === selfId) return t(`${nameOf(fromId)} te debe ${amount}`, `${nameOf(fromId)} owes you ${amount}`);
    return t(`${nameOf(fromId)} debe ${amount} a ${nameOf(toId)}`, `${nameOf(fromId)} owes ${nameOf(toId)} ${amount}`);
  };
  const paidText = ({ fromId, toId, amountCents }: Debt) => {
    const amount = money(amountCents);
    if (fromId === selfId) return t(`Pagaste ${amount} a ${nameOf(toId)}`, `You paid ${nameOf(toId)} ${amount}`);
    if (toId === selfId) return t(`${nameOf(fromId)} te pagó ${amount}`, `${nameOf(fromId)} paid you ${amount}`);
    return t(`${nameOf(fromId)} pagó ${amount} a ${nameOf(toId)}`, `${nameOf(fromId)} paid ${nameOf(toId)} ${amount}`);
  };

  async function run(key: string, action: Promise<ActionResult<void>>, done: string) {
    setBusy(key);
    const result = await action;
    setBusy(null);
    if (result.ok) toast.success(done);
    else toast.error(result.error);
    // También si falla: puede que otra persona lo haya cambiado y esto se haya quedado viejo.
    router.refresh();
  }

  async function settle() {
    if (!settling) return;
    const { fromId, toId, amountCents } = settling;
    await run("settle", settleDebt(id, { fromId, toId, amountCents }), t("Pago marcado", "Payment marked"));
    setSettling(null);
  }

  return (
    <section aria-labelledby="balance" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
        <div className="min-w-0">
          <h2 id="balance" className="text-xl font-bold">
            {t("Quién debe a quién", "Who owes whom")}
          </h2>
          <p className="text-sm text-fg-muted">
            {t(
              `${money(balance.totalCents)} en gastos desde el ${formatDate(balance.since, "medium", locale)}`,
              `${money(balance.totalCents)} in expenses since ${formatDate(balance.since, "medium", locale)}`,
            )}
          </p>
        </div>
        {canSetSince && (
          <Button variant="ghost" size="sm" leftIcon={<CalendarDays />} onClick={() => allows(setBalanceSinceAction) && setSinceOpen(true)} className="-ml-3 sm:ml-0">
            {t("Cambiar fecha", "Change date")}
          </Button>
        )}
      </div>

      <Card padding="none" className="divide-y divide-line/80 overflow-hidden">
        {balance.debts.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-4 font-medium text-success-fg">
            <Check aria-hidden className="size-5 shrink-0" strokeWidth={2.6} />
            {t("Estáis en paz: nadie debe nada.", "You're all square: nobody owes anything.")}
          </p>
        ) : (
          <ul aria-label={t("Pagos pendientes", "Pending payments")} className="divide-y divide-line/80">
            {balance.debts.map((debt) => (
              <li key={`${debt.fromId}-${debt.toId}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
                <span className="min-w-0 flex-1 basis-40 font-semibold text-fg [overflow-wrap:anywhere]">{debtText(debt)}</span>
                {debt.canSettle && (
                  <Button size="sm" variant="soft" leftIcon={<Check strokeWidth={2.6} />} onClick={() => setSettling(debt)}>
                    {t("Marcar pagado", "Mark as paid")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <ul aria-label={t("Lo que ha apuntado cada uno", "What each person has added")} className="divide-y divide-line/80">
          {balance.people.map((person) => (
            <li key={person.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={nameOf(person.id)} size="sm" decorative />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium leading-snug text-fg [overflow-wrap:anywhere]">
                  {nameOf(person.id)}
                  {known.has(person.id) && <span className="font-normal text-fg-muted"> · {formatShare(known.get(person.id)?.bps ?? 0, locale)}</span>}
                </span>
                <span className="mt-0.5 block text-sm leading-snug text-fg-muted">
                  {t(
                    `${person.id === selfId ? "Has" : "Ha"} apuntado ${money(person.paidCents)} · ${person.id === selfId ? "te" : "le"} tocan ${money(person.owedCents)}`,
                    `Added ${money(person.paidCents)} · share ${money(person.owedCents)}`,
                  )}
                </span>
              </span>
              <span className={cn("money shrink-0 text-right text-[15px] font-semibold", person.netCents > 0 ? "text-success-fg" : person.netCents < 0 ? "text-danger-fg" : "text-fg-muted")}>
                {money(person.netCents, true)}
              </span>
            </li>
          ))}
        </ul>

        {balance.settlements.length > 0 && (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-sm font-medium text-fg-muted hover:text-fg">
              {t(`Pagos marcados (${balance.settlements.length})`, `Marked payments (${balance.settlements.length})`)}
            </summary>
            <ul className="divide-y divide-line/80 border-t border-line/80">
              {balance.settlements.map((s) => (
                <li key={s.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug text-fg [overflow-wrap:anywhere]">{paidText(s)}</span>
                    <span className="block text-sm text-fg-muted">{formatDate(s.date, "medium", locale)}</span>
                  </span>
                  {s.canUndo && (
                    <IconButton
                      variant="ghost"
                      aria-label={`${t("Deshacer", "Undo")}: ${paidText(s)}`}
                      disabled={busy !== null}
                      onClick={() => void run(s.id, undoSettlement(id, s.id), t("Pago desmarcado: vuelve al balance", "Payment unmarked: it's back in the balance"))}
                    >
                      <Undo2 />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>
      <p className="px-1 text-xs text-fg-subtle">
        {t(
          "Cada gasto cuenta como pagado por quien lo apunta y se reparte con el porcentaje de ese día. Los ingresos y traspasos no entran.",
          "Each expense counts as paid by whoever added it and is split using that day's percentages. Income and transfers aren't included.",
        )}
      </p>

      <ConfirmDialog
        open={settling !== null}
        onClose={() => setSettling(null)}
        onConfirm={settle}
        loading={busy === "settle"}
        title={t("¿Marcar como pagado?", "Mark as paid?")}
        description={
          settling
            ? `${debtText(settling)}. ${t("Solo se apunta aquí: no mueve dinero, no cuenta como gasto ni ingreso y no cambia el saldo.", "This is only noted here: it doesn't move money, count as an expense or income, or change the balance.")}`
            : undefined
        }
        confirmLabel={t("Marcar pagado", "Mark as paid")}
        tone="brand"
      />
      {canSetSince && <SinceSheet key={String(sinceOpen)} open={sinceOpen} onClose={() => setSinceOpen(false)} accountId={id} since={balance.since} />}
    </section>
  );
}

function SinceSheet({ open, onClose, accountId, since }: { open: boolean; onClose: () => void; accountId: string; since: string }) {
  const setBalanceSince = useAction(setBalanceSinceAction);
  const { t } = useI18n();
  const router = useRouter();
  const [date, setDate] = useState(since);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await setBalanceSince(accountId, date);
    setSaving(false);
    if (!result.ok) {
      setError(result.fieldErrors?.since ?? result.error);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("Contar gastos desde", "Count expenses from")}
      description={t(
        "Cambia lo que debe cada uno. A los gastos de antes de poner porcentajes se les aplican los primeros que hubo.",
        "This changes what each person owes. Expenses from before there were percentages use the first ones you set.",
      )}
    >
      <form noValidate onSubmit={save} className="flex flex-col gap-6">
        <Field label={t("Fecha", "Date")} error={error}>
          <Input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Button type="submit" size="lg" fullWidth loading={saving}>
          {t("Guardar", "Save")}
        </Button>
      </form>
    </Sheet>
  );
}

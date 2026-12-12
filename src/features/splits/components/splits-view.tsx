"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import {
  AmountInput,
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  FieldError,
  IconButton,
  Input,
  PageHeader,
  ProgressBar,
  SegmentedControl,
  Sheet,
  Switch,
  toast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SplitExpense } from "@/lib/db/schema";
import { formatDate, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deleteSplitAction, saveSplitAction, setPaidAction } from "../actions";
import { balance, equalShares, summarizeSplits } from "../calc";

export interface SplitsViewProps {
  splits: SplitExpense[];
  currency: string;
  today: ISODate;
}

export function SplitsView({ splits, currency, today }: SplitsViewProps) {
  const [editing, setEditing] = useState<{ open: boolean; split: SplitExpense | null; key: number }>({ open: false, split: null, key: 0 });
  const open = (split: SplitExpense | null) => setEditing((e) => ({ open: true, split, key: e.key + 1 }));
  const totals = summarizeSplits(splits);
  const openSplits = splits.filter((s) => !balance(s).settled);
  const settled = splits.filter((s) => balance(s).settled);

  return (
    <>
      <PageHeader
        title="Dividir gastos"
        subtitle="Una cena, un viaje, un regalo: cuánto pone cada uno y quién te ha pagado ya"
        actions={
          splits.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              Nuevo
            </Button>
          ) : undefined
        }
      />

      {splits.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="Nada que repartir todavía"
          description="¿Cena de 100 € entre 4? Escribe el total y los nombres: te decimos cuánto paga cada uno y marcas con un check a quien ya te ha pagado."
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              Dividir un gasto
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <div className="flex flex-col gap-5">
          <Card radius="blob" className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm text-fg-muted">Te deben en total</p>
              <p className="money text-3xl font-extrabold text-fg">{formatMoney(totals.owedCents, currency)}</p>
            </div>
            <Badge tone={totals.openCount ? "warning" : "success"}>
              {totals.openCount ? `${totals.openCount} ${totals.openCount === 1 ? "cuenta abierta" : "cuentas abiertas"}` : "Todo cobrado"}
            </Badge>
          </Card>

          <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
            {openSplits.map((s) => (
              <li key={s.id}>
                <SplitCard split={s} onEdit={() => open(s)} />
              </li>
            ))}
          </ul>
          {settled.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-sm font-semibold text-fg-muted">Cobrados</h2>
              <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
                {settled.map((s) => (
                  <li key={s.id}>
                    <SplitCard split={s} onEdit={() => open(s)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <SplitSheet
        key={editing.key}
        open={editing.open}
        split={editing.split}
        currency={currency}
        today={today}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
      />
    </>
  );
}

function SplitCard({ split, onEdit }: { split: SplitExpense; onEdit: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const b = balance(split);
  const others = split.participants.filter((p) => !p.isMe);
  const othersTotal = b.owedCents + b.collectedCents;

  async function toggle(participantId: string, paid: boolean) {
    setBusy(participantId);
    const result = await setPaidAction({ splitId: split.id, participantId, paid });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <Card padding="none" className="flex h-full flex-col overflow-hidden">
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-lg font-bold text-fg">{split.title}</h3>
          <p className="text-sm text-fg-muted">
            {formatDate(split.date, "medium")} · {split.participants.length} personas
            {split.mode === "equal" ? " a partes iguales" : ""}
          </p>
        </div>
        <span className="money shrink-0 text-xl font-bold text-fg">{formatMoney(split.totalCents, split.currency)}</span>
        <IconButton aria-label={`Editar ${split.title}`} onClick={onEdit} className="-mr-2 -mt-2">
          <Pencil />
        </IconButton>
      </div>

      {othersTotal > 0 && (
        <div className="px-4 pb-3 sm:px-5">
          <ProgressBar value={b.collectedCents / othersTotal} size="sm" tone="success" ariaLabel="Cobrado" />
          <p className="mt-1.5 text-xs text-fg-subtle">
            Cobrado {formatMoney(b.collectedCents, split.currency)} de {formatMoney(othersTotal, split.currency)}
          </p>
        </div>
      )}

      <ul className="mt-auto divide-y divide-line border-t border-line">
        {split.participants.map((p) => (
          <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2 sm:px-5">
            <Avatar name={p.name} size="sm" />
            <span className={cn("min-w-0 flex-1 truncate text-[15px] font-medium", p.paid && !p.isMe ? "text-fg-muted line-through decoration-1" : "text-fg")}>
              {p.name}
            </span>
            <span className="money text-[15px] font-semibold text-fg">{formatMoney(p.shareCents, split.currency)}</span>
            {p.isMe ? (
              <span className="w-11 text-center text-xs text-fg-subtle">tú</span>
            ) : (
              <button
                type="button"
                role="checkbox"
                aria-checked={p.paid}
                aria-label={p.paid ? `${p.name} ya ha pagado. Desmarcar` : `Marcar que ${p.name} ha pagado`}
                disabled={busy === p.id}
                onClick={() => toggle(p.id, !p.paid)}
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-full border-2 transition-[background-color,border-color,transform] duration-200 active:scale-90 disabled:opacity-50",
                  p.paid ? "border-success bg-success text-white" : "border-line-strong text-transparent hover:border-success hover:text-success-fg",
                )}
              >
                <Check className="size-5" strokeWidth={3} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 && b.settled && <p className="bg-success/10 px-4 py-2 text-center text-sm font-medium text-success-fg sm:px-5">Todo cobrado</p>}
    </Card>
  );
}

interface PersonDraft {
  key: string;
  id?: string;
  name: string;
  shareCents: number | null;
}

let draftSeq = 0;
const draftKey = () => `p${++draftSeq}`;

function SplitSheet({
  open,
  split,
  currency,
  today,
  onClose,
}: {
  open: boolean;
  split: SplitExpense | null;
  currency: string;
  today: ISODate;
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  const me = split?.participants.find((p) => p.isMe);
  const [title, setTitle] = useState(split?.title ?? "");
  const [totalCents, setTotalCents] = useState<number | null>(split?.totalCents ?? null);
  const [date, setDate] = useState(split?.date ?? today);
  const [mode, setMode] = useState<"equal" | "custom">(split?.mode ?? "equal");
  const [includeMe, setIncludeMe] = useState(split ? Boolean(me) : true);
  const [myShare, setMyShare] = useState<number | null>(me?.shareCents ?? null);
  const [people, setPeople] = useState<PersonDraft[]>(
    split
      ? split.participants.filter((p) => !p.isMe).map((p) => ({ key: draftKey(), id: p.id, name: p.name, shareCents: p.shareCents }))
      : [
          { key: draftKey(), name: "", shareCents: null },
          { key: draftKey(), name: "", shareCents: null },
        ],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  // La persona recién añadida recibe el foco para escribir su nombre sin tocar más.
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const count = people.length + (includeMe ? 1 : 0);
  const preview = totalCents && count ? equalShares(totalCents, count) : [];
  const customSum = (includeMe ? (myShare ?? 0) : 0) + people.reduce((s, p) => s + (p.shareCents ?? 0), 0);
  const update = (key: string, patch: Partial<PersonDraft>) => setPeople((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  function submit() {
    startTransition(async () => {
      const result = await saveSplitAction(split?.id ?? null, {
        title,
        totalCents,
        currency,
        date,
        mode,
        includeMe,
        myShareCents: myShare ?? 0,
        people: people.map((p) => ({ id: p.id, name: p.name, shareCents: p.shareCents ?? 0 })),
        note: null,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(split ? "Reparto actualizado" : "Gasto dividido");
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!split) return;
    const result = await deleteSplitAction(split.id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setConfirm(false);
    onClose();
    router.refresh();
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={saving ? () => {} : onClose}
        title={split ? "Editar reparto" : "Dividir un gasto"}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            Guardar
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-5"
        >
          <Field label="Concepto" error={errors.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Cena del viernes" maxLength={80} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Total" error={errors.totalCents}>
              <AmountInput currency={currency} valueCents={totalCents} onChangeCents={setTotalCents} />
            </Field>
            <Field label="Fecha" error={errors.date}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>

          <SegmentedControl
            ariaLabel="Cómo se reparte"
            fullWidth
            value={mode}
            onChange={setMode}
            options={[
              { value: "equal", label: "A partes iguales" },
              { value: "custom", label: "Importes a mano" },
            ]}
          />

          <label className="flex items-center justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3">
            <span className="text-[15px] font-medium text-fg">Yo también pago mi parte</span>
            <Switch checked={includeMe} onCheckedChange={setIncludeMe} aria-label="Incluirme en el reparto" />
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-fg">Personas</span>
            <ul className="flex flex-col gap-2">
              {includeMe && (
                <li className="flex items-center gap-2">
                  <span className="flex h-12 min-w-0 flex-1 items-center rounded-field bg-surface-sunken px-4 text-fg-muted">Yo</span>
                  {mode === "custom" ? (
                    <div className="w-36 shrink-0">
                      <AmountInput currency={currency} valueCents={myShare} onChangeCents={setMyShare} aria-label="Mi parte" />
                    </div>
                  ) : (
                    <span className="money w-28 shrink-0 text-right font-semibold text-fg">{preview[0] !== undefined ? formatMoney(preview[0], currency) : "—"}</span>
                  )}
                  <span className="size-11 shrink-0" />
                </li>
              )}
              {people.map((p, i) => (
                <li key={p.key} className="flex items-center gap-2">
                  <Input
                    className="min-w-0 flex-1"
                    autoFocus={p.key === focusKey}
                    value={p.name}
                    onChange={(e) => update(p.key, { name: e.target.value })}
                    placeholder={`Persona ${i + 1}`}
                    aria-label={`Nombre de la persona ${i + 1}`}
                    maxLength={40}
                  />
                  {mode === "custom" ? (
                    <div className="w-36 shrink-0">
                      <AmountInput
                        currency={currency}
                        valueCents={p.shareCents}
                        onChangeCents={(c) => update(p.key, { shareCents: c })}
                        aria-label={`Parte de la persona ${i + 1}`}
                      />
                    </div>
                  ) : (
                    <span className="money w-28 shrink-0 text-right font-semibold text-fg">
                      {preview[i + (includeMe ? 1 : 0)] !== undefined ? formatMoney(preview[i + (includeMe ? 1 : 0)], currency) : "—"}
                    </span>
                  )}
                  <IconButton
                    aria-label={`Quitar a la persona ${i + 1}`}
                    disabled={people.length <= 1}
                    onClick={() => setPeople((list) => list.filter((x) => x.key !== p.key))}
                  >
                    <X />
                  </IconButton>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus />}
              className="self-start"
              onClick={() => {
                const key = draftKey();
                setFocusKey(key);
                setPeople((list) => [...list, { key, name: "", shareCents: null }]);
              }}
            >
              Añadir persona
            </Button>
            {mode === "custom" && totalCents ? (
              <p className={cn("text-sm", customSum === totalCents ? "text-success-fg" : "text-warning-fg")}>
                Suman {formatMoney(customSum, currency)} de {formatMoney(totalCents, currency)}
              </p>
            ) : null}
            {(errors.people || errors["people.0.name"]) && <FieldError>{errors.people || errors["people.0.name"]}</FieldError>}
          </div>

          {split && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center text-danger-fg hover:bg-danger/10 hover:text-danger-fg"
            >
              Eliminar reparto
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        title="¿Eliminar este reparto?"
        confirmLabel="Eliminar"
        tone="danger"
      />
    </>
  );
}

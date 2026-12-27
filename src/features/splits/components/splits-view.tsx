"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "@/components/host/navigation";
import { Check, Link2, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import { useAction, useAllows } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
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
  Select,
  Sheet,
  Switch,
  toast,
} from "@/components/ui";
import { defaultAccount, type AccountOption } from "@/features/accounts/calc";
import { AccountSelect } from "@/features/accounts/components/account-select";
import { OwnAvatar } from "@/features/profile/components/own-avatar";
import { FALLBACK_CATEGORY, categoryName, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate, type ISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { createSplitLinkAction, deleteSplitAction, recordSplitAction, resolveClaimAction, saveSplitAction, setPaidAction } from "../actions";
import { balance, equalShares, pendingClaims, type SplitView } from "../calc";
import { SplitLinkSheet } from "./split-link-sheet";

export interface SplitsViewProps {
  splits: SplitView[];
  /** Ya convertidos a `currency`. */
  totals: { owedCents: number; openCount: number; approximate: boolean };
  /** Categorías de gasto. */
  categories: Category[];
  accounts: AccountOption[];
  currency: string;
  today: ISODate;
  /** Nombre que se propone para el enlace de un reparto. */
  payerName: string;
}

export function SplitsView({ splits, totals, categories, accounts, currency, today, payerName }: SplitsViewProps) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState<{ open: boolean; split: SplitView | null; key: number }>({ open: false, split: null, key: 0 });
  const open = (split: SplitView | null) => setEditing((e) => ({ open: true, split, key: e.key + 1 }));
  const openSplits = splits.filter((s) => !balance(s).settled);
  const settled = splits.filter((s) => balance(s).settled);
  const claims = pendingClaims(splits);

  return (
    <>
      <PageHeader
        title={t("Dividir gastos", "Split bills")}
        subtitle={t("Una cena, un viaje, un regalo: cuánto pone cada uno y quién te ha pagado ya", "A dinner, a trip, a present: how much each person owes and who has already paid you")}
        actions={
          splits.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              {t("Nuevo", "New")}
            </Button>
          ) : undefined
        }
      />

      {splits.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={t("Nada que repartir todavía", "Nothing to split yet")}
          description={t("¿Cena de 100 € entre 4? Escribe el total y los nombres: te decimos cuánto paga cada uno y marcas con un check a quien ya te ha pagado.", "A €100 dinner between 4? Enter the total and the names: we'll tell you what each person owes, and you tick off whoever has paid you.")}
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => open(null)}>
              {t("Dividir un gasto", "Split a bill")}
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <div className="flex flex-col gap-5">
          <Card radius="blob" className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm text-fg-muted">{t("Te deben en total", "You're owed in total")}</p>
              <p className="money text-3xl font-extrabold text-fg">{formatMoney(totals.owedCents, currency, { locale })}</p>
              {totals.approximate && (
                <p className="mt-1 text-sm text-fg-muted">
                  {t("Hay repartos en otra moneda sin tipo de cambio disponible: el total es aproximado.", "Some bills are in a currency with no exchange rate available, so the total is approximate.")}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {claims > 0 && <Badge tone="info">{t(`${claims} por confirmar`, `${claims} to confirm`)}</Badge>}
              <Badge tone={totals.openCount ? "warning" : "success"}>
                {totals.openCount ? `${totals.openCount} ${totals.openCount === 1 ? t("cuenta abierta", "open bill") : t("cuentas abiertas", "open bills")}` : t("Todo cobrado", "All settled")}
              </Badge>
            </div>
          </Card>

          <h2 className="sr-only">{t("Por cobrar", "Open")}</h2>
          <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
            {openSplits.map((s) => (
              <li key={s.id}>
                <SplitCard split={s} payerName={payerName} onEdit={() => open(s)} />
              </li>
            ))}
          </ul>
          {settled.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-sm font-semibold text-fg-muted">{t("Cobrados", "Settled")}</h2>
              <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
                {settled.map((s) => (
                  <li key={s.id}>
                    <SplitCard split={s} payerName={payerName} onEdit={() => open(s)} />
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
        categories={categories}
        accounts={accounts}
        baseCurrency={currency}
        today={today}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
      />
    </>
  );
}

function SplitCard({ split, payerName, onEdit }: { split: SplitView; payerName: string; onEdit: () => void }) {
  const setPaid = useAction(setPaidAction);
  const resolveClaim = useAction(resolveClaimAction);
  const recordSplit = useAction(recordSplitAction);
  const allows = useAllows();
  const { t, locale } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const b = balance(split);
  const others = split.participants.filter((p) => !p.isMe);
  const othersTotal = b.owedCents + b.collectedCents;

  /** Marca, desmarca o responde a un aviso, y dice si ha entrado un ingreso. */
  async function change(participantId: string, action: Promise<ActionResult<SplitView>>) {
    setBusy(participantId);
    const result = await action;
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      router.refresh();
      return;
    }
    const person = result.data.participants.find((p) => p.id === participantId);
    if (person?.paymentTxId) {
      const amount = formatMoney(person.shareCents, split.currency, { locale });
      toast.success(t(`Ingreso de ${amount} apuntado en Movimientos`, `${amount} added to Transactions as income`));
    }
    router.refresh();
  }

  const toggle = (participantId: string, paid: boolean) => change(participantId, setPaid({ splitId: split.id, participantId, paid }));
  const answer = (participantId: string, accept: boolean) => change(participantId, resolveClaim({ splitId: split.id, participantId, accept }));

  async function record() {
    setBusy(split.id);
    const result = await recordSplit(split.id);
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(t("Apuntado en Movimientos", "Added to Transactions"));
    router.refresh();
  }

  return (
    <Card padding="none" className="flex h-full flex-col overflow-hidden">
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 break-words font-display text-lg font-bold leading-snug text-fg">{split.title}</h3>
          <p className="text-sm text-fg-muted">
            {formatDate(split.date, "medium", locale)} · {split.participants.length}{" "}
            {t("personas", split.participants.length === 1 ? "person" : "people")}
            {split.mode === "equal" ? t(" a partes iguales", ", split equally") : ""}
          </p>
        </div>
        <span className="money shrink-0 text-xl font-bold text-fg">{formatMoney(split.totalCents, split.currency, { locale })}</span>
        <IconButton aria-label={`${t("Editar", "Edit")} ${split.title}`} onClick={onEdit} className="-mr-2 -mt-2">
          <Pencil />
        </IconButton>
      </div>

      {othersTotal > 0 && (
        <div className="px-4 pb-3 sm:px-5">
          <ProgressBar value={b.collectedCents / othersTotal} size="sm" tone="success" ariaLabel={t("Cobrado", "Collected")} />
          <p className="mt-1.5 text-xs text-fg-subtle">
            {t("Cobrado", "Collected")} {formatMoney(b.collectedCents, split.currency, { locale })} {t("de", "of")}{" "}
            {formatMoney(othersTotal, split.currency, { locale })}
          </p>
        </div>
      )}

      {!split.expenseTxId && (
        <div className="flex items-center justify-between gap-3 px-4 pb-3 sm:px-5">
          <p className="min-w-0 text-sm text-fg-muted">{t("Este gasto no está en Movimientos.", "This expense isn't in Transactions.")}</p>
          <Button variant="secondary" size="sm" loading={busy === split.id} onClick={record} className="shrink-0">
            {t("Apuntarlo", "Add it")}
          </Button>
        </div>
      )}

      {others.length > 0 && (!b.settled || split.link?.live) && (
        <div className="flex items-center justify-between gap-3 px-4 pb-3 sm:px-5">
          <p className="min-w-0 text-sm text-fg-muted">
            {split.link?.live
              ? t("Hay un enlace activo para ver cada parte.", "There's an active link to see each share.")
              : t("Envía un enlace para que cada uno vea su parte.", "Send a link so everyone can see their share.")}
          </p>
          <Button
            variant="soft"
            size="sm"
            leftIcon={<Link2 />}
            aria-label={t(`Enlace de ${split.title}`, `Link for ${split.title}`)}
            onClick={() => allows(createSplitLinkAction) && setSharing(true)}
            className="shrink-0"
          >
            {t("Enlace", "Link")}
          </Button>
        </div>
      )}

      <ul className="mt-auto divide-y divide-line border-t border-line">
        {split.participants.map((p) => (
          <li key={p.id} className="flex min-h-14 flex-wrap items-center gap-x-3 px-4 py-2 sm:px-5">
            {p.isMe ? <OwnAvatar name={t("Yo", "Me")} size={32} /> : <Avatar name={p.name} size="sm" decorative />}
            <span className={cn("min-w-0 flex-1 truncate text-[15px] font-medium", p.paid && !p.isMe ? "text-fg-muted line-through decoration-1" : "text-fg")}>
              {p.isMe ? t("Yo", "Me") : p.name}
              {!p.paid && p.claim?.status === "rejected" && <span className="block truncate text-xs font-normal text-fg-subtle">{t("Rechazaste su aviso", "You declined their notice")}</span>}
            </span>
            <span className="money text-[15px] font-semibold text-fg">{formatMoney(p.shareCents, split.currency, { locale })}</span>
            {p.isMe ? (
              <span className="w-11 text-center text-xs text-fg-subtle">{t("tú", "you")}</span>
            ) : !p.paid && p.claim?.status === "pending" ? (
              <div className="flex w-full flex-wrap items-center gap-2 pb-1 pl-11 pt-1">
                <p className="w-full text-sm font-medium text-info-fg">{t("Dice que ya ha pagado", "Says they've paid")}</p>
                <Button size="sm" loading={busy === p.id} onClick={() => answer(p.id, true)} aria-label={t(`Confirmar el pago de ${p.name}`, `Confirm ${p.name}'s payment`)}>
                  {t("Confirmar", "Confirm")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === p.id}
                  onClick={() => answer(p.id, false)}
                  aria-label={t(`No me ha llegado el pago de ${p.name}`, `Not received: ${p.name}'s payment`)}
                >
                  {t("No me ha llegado", "Not received")}
                </Button>
              </div>
            ) : (
              <button
                type="button"
                role="checkbox"
                aria-checked={p.paid}
                aria-label={
                  p.paid
                    ? t(`${p.name} ya ha pagado. Desmarcar`, `${p.name} has paid. Untick`)
                    : t(`Marcar que ${p.name} ha pagado`, `Mark ${p.name} as paid`)
                }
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
      {others.length > 0 && b.settled && <p className="bg-success/10 px-4 py-2 text-center text-sm font-medium text-success-fg sm:px-5">{t("Todo cobrado", "All settled")}</p>}
      <SplitLinkSheet open={sharing} onClose={() => setSharing(false)} split={split} defaultPayerName={payerName} />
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
  categories,
  accounts: allAccounts,
  baseCurrency,
  today,
  onClose,
}: {
  open: boolean;
  split: SplitView | null;
  categories: Category[];
  accounts: AccountOption[];
  baseCurrency: string;
  today: ISODate;
  onClose: () => void;
}) {
  const saveSplit = useAction(saveSplitAction);
  const deleteSplit = useAction(deleteSplitAction);
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  // Un reparto conserva su moneda aunque luego se cambie la principal.
  const currency = split?.currency ?? baseCurrency;
  const accounts = allAccounts.filter((a) => a.currency === currency);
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
  const [categoryId, setCategoryId] = useState(() => categories.find((c) => c.id === split?.categoryId)?.id ?? FALLBACK_CATEGORY.expense);
  const [account, setAccount] = useState<AccountOption | null>(
    () => (split?.accountId === undefined ? defaultAccount(accounts) : accounts.find((a) => a.id === split.accountId)) ?? null,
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
      const result = await saveSplit(split?.id ?? null, {
        title,
        totalCents,
        currency,
        date,
        mode,
        includeMe,
        myShareCents: myShare ?? 0,
        people: people.map((p) => ({ id: p.id, name: p.name, shareCents: p.shareCents ?? 0 })),
        categoryId,
        accountId: account?.id ?? null,
        note: null,
      });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(split ? t("Reparto actualizado", "Split updated") : t("Gasto dividido y apuntado en Movimientos", "Bill split and added to Transactions"));
      onClose();
      router.refresh();
    });
  }

  async function remove() {
    if (!split) return;
    const result = await deleteSplit(split.id);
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
        title={split ? t("Editar reparto", "Edit split") : t("Dividir un gasto", "Split a bill")}
        footer={
          <Button type="submit" form={formId} size="lg" fullWidth loading={saving}>
            {t("Guardar", "Save")}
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
          <Field label={t("Concepto", "What for")} error={errors.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Cena del viernes", "Friday dinner")} maxLength={80} />
          </Field>
          <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2">
            <Field label="Total" error={errors.totalCents}>
              <AmountInput currency={currency} valueCents={totalCents} onChangeCents={setTotalCents} />
            </Field>
            <Field label={t("Fecha", "Date")} error={errors.date}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          <Field label={t("Categoría del gasto", "Expense category")} error={errors.categoryId}>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c, lang)}
                </option>
              ))}
            </Select>
          </Field>
          {accounts.length > 0 && (
            <Field
              label={t("Cuenta", "Account")}
              hint={t("De aquí sale el total y aquí entra lo que te paguen.", "The total comes out of here, and what people pay you goes in.")}
              error={errors.accountId}
            >
              <AccountSelect accounts={accounts} value={account?.id ?? null} onChange={setAccount} />
            </Field>
          )}

          <SegmentedControl
            ariaLabel={t("Cómo se reparte", "How to split it")}
            fullWidth
            value={mode}
            onChange={setMode}
            options={[
              { value: "equal", label: t("A partes iguales", "Equally") },
              { value: "custom", label: t("Importes a mano", "Custom amounts") },
            ]}
          />

          <label className="flex items-center justify-between gap-3 rounded-field bg-surface-sunken px-4 py-3">
            <span className="text-[15px] font-medium text-fg">{t("Yo también pago mi parte", "I'm paying my share too")}</span>
            <Switch checked={includeMe} onCheckedChange={setIncludeMe} aria-label={t("Incluirme en el reparto", "Include me in the split")} />
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-fg">{t("Personas", "People")}</span>
            <ul className="flex flex-col gap-2">
              {includeMe && (
                <li className="flex items-center gap-2">
                  <span className="flex h-12 min-w-0 flex-1 items-center rounded-field bg-surface-sunken px-4 text-fg-muted">{t("Yo", "Me")}</span>
                  {mode === "custom" ? (
                    <div className="w-36 shrink-0">
                      <AmountInput currency={currency} valueCents={myShare} onChangeCents={setMyShare} aria-label={t("Mi parte", "My share")} />
                    </div>
                  ) : (
                    <span className="money w-28 shrink-0 text-right font-semibold text-fg">{preview[0] !== undefined ? formatMoney(preview[0], currency, { locale }) : "—"}</span>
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
                    placeholder={`${t("Persona", "Person")} ${i + 1}`}
                    aria-label={`${t("Nombre de la persona", "Name of person")} ${i + 1}`}
                    maxLength={40}
                  />
                  {mode === "custom" ? (
                    <div className="w-36 shrink-0">
                      <AmountInput
                        currency={currency}
                        valueCents={p.shareCents}
                        onChangeCents={(c) => update(p.key, { shareCents: c })}
                        aria-label={`${t("Parte de la persona", "Share for person")} ${i + 1}`}
                      />
                    </div>
                  ) : (
                    <span className="money w-28 shrink-0 text-right font-semibold text-fg">
                      {preview[i + (includeMe ? 1 : 0)] !== undefined ? formatMoney(preview[i + (includeMe ? 1 : 0)], currency, { locale }) : "—"}
                    </span>
                  )}
                  <IconButton
                    aria-label={`${t("Quitar a la persona", "Remove person")} ${i + 1}`}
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
              {t("Añadir persona", "Add person")}
            </Button>
            {mode === "custom" && totalCents ? (
              <p className={cn("text-sm", customSum === totalCents ? "text-success-fg" : "text-warning-fg")}>
                {t(
                  `Suman ${formatMoney(customSum, currency, { locale })} de ${formatMoney(totalCents, currency, { locale })}`,
                  `Adds up to ${formatMoney(customSum, currency, { locale })} of ${formatMoney(totalCents, currency, { locale })}`,
                )}
              </p>
            ) : null}
            {(errors.people || errors["people.0.name"]) && <FieldError>{errors.people || errors["people.0.name"]}</FieldError>}
          </div>

          {split && (
            <Button
              variant="ghost-danger"
              size="sm"
              leftIcon={<Trash2 />}
              onClick={() => setConfirm(true)}
              className="self-center"
            >
              {t("Eliminar reparto", "Delete split")}
            </Button>
          )}
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        title={t("¿Eliminar este reparto?", "Delete this split?")}
        description={t("También se borran de Movimientos el gasto y los ingresos que apuntó.", "The expense and income it added to Transactions are deleted too.")}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </>
  );
}

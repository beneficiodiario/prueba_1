"use client";

import { useState, type ReactNode } from "react";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { Archive, ArchiveRestore, ChevronRight, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, ConfirmDialog, IconTile, PageHeader, ProgressBar, ProgressRing, toast } from "@/components/ui";
import { AccountTile } from "@/features/accounts/components/account-tile";
import { cn } from "@/lib/cn";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import type { GoalContribution } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/result";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import { archiveGoalAction, deleteContributionAction, deleteGoalAction, restoreGoalAction } from "../actions";
import { PACE_MIN_DAYS, type GoalAccount, type GoalProgress, type GoalView } from "../calc";
import type { GoalAccountOption, GoalDetail } from "../service";
import { percentText } from "../text";
import { GoalCelebration } from "./celebration";
import { ContributionSheet, type ContributionKind } from "./contribution-sheet";
import { GoalTile } from "./goal-card";
import { DeleteGoalDialog, GoalSheet } from "./goal-sheet";

/** Aportaciones que se pintan de entrada. */
const HISTORY_PREVIEW = 20;

export interface GoalScreenProps extends GoalDetail {
  accounts: GoalAccountOption[];
  baseCurrency: string;
  today: string;
}

type OpenSheet = "edit" | ContributionKind | null;

export function GoalScreen({ goal, accountId, contributions, queue, accounts, baseCurrency, today }: GoalScreenProps) {
  const restoreGoal = useAction(restoreGoalAction);
  const archiveGoal = useAction(archiveGoalAction);
  const deleteGoal = useAction(deleteGoalAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const [sheet, setSheet] = useState<{ open: OpenSheet; key: number }>({ open: null, key: 0 });
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const show = (open: OpenSheet) => setSheet((s) => ({ open, key: s.key + 1 }));
  const close = () => setSheet((s) => ({ ...s, open: null }));
  const archived = goal.archivedAt !== null;
  const { source, progress } = goal;
  const manual = source.kind === "manual" && !archived;

  async function run(action: Promise<ActionResult<void>>, message: string, after: () => void = () => router.refresh()) {
    setBusy(true);
    const result = await action;
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(message, { description: goal.name });
    after();
  }
  const toList = () => router.replace(routes.goals);

  return (
    <>
      <PageHeader
        back={{ href: routes.goals, label: t("Objetivos", "Goals") }}
        title={<span className="[overflow-wrap:anywhere]">{goal.name}</span>}
        subtitle={
          archived
            ? t(
                `Archivado el ${formatDate(dateInTimeZone(new Date(goal.archivedAt ?? 0)), "medium", locale)}: ya no reserva dinero`,
                `Archived on ${formatDate(dateInTimeZone(new Date(goal.archivedAt ?? 0)), "medium", locale)}: it no longer reserves money`,
              )
            : goal.deadline
              ? t(`Para el ${formatDate(goal.deadline, "medium", locale)}`, `By ${formatDate(goal.deadline, "medium", locale)}`)
              : t("Sin fecha límite", "No deadline")
        }
        actions={
          archived ? (
            <>
              <Button size="sm" variant="secondary" leftIcon={<ArchiveRestore />} loading={busy} onClick={() => run(restoreGoal(goal.id), t("Objetivo recuperado", "Goal restored"))}>
                {t("Recuperar", "Restore")}
              </Button>
              <Button size="sm" variant="ghost-danger" leftIcon={<Trash2 />} onClick={() => setConfirmDelete(true)}>
                {t("Eliminar", "Delete")}
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" leftIcon={<Archive />} loading={busy} onClick={() => run(archiveGoal(goal.id), t("Objetivo archivado", "Goal archived"), toList)}>
                {t("Archivar", "Archive")}
              </Button>
              <Button size="sm" variant="secondary" leftIcon={<Pencil />} onClick={() => show("edit")}>
                {t("Editar", "Edit")}
              </Button>
            </>
          )
        }
      />

      <div className="flex flex-col gap-5">
        <Card radius="blob" padding="lg" className="flex flex-col gap-5">
          <div className="flex items-center gap-4 sm:gap-6">
            <ProgressRing
              value={(progress?.percent ?? 0) / 100}
              size={104}
              thickness={10}
              tone={progress?.reached ? "success" : "brand"}
              ariaLabel={t("Avance", "Progress")}
            >
              {progress ? <span className="money text-xl font-extrabold text-fg">{percentText(progress.percent, { t })}</span> : <GoalTile goal={goal} />}
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-fg-muted">{archived ? t("Tenía apartado", "Had set aside") : source.kind === "account" ? t("De tu cuenta, para esto", "From your account, for this") : t("Apartado", "Set aside")}</p>
              <p className="money text-[clamp(1.5rem,8vw,2.75rem)] font-extrabold leading-tight text-fg [overflow-wrap:anywhere]">
                {progress ? formatMoney(progress.savedCents, goal.currency, { locale }) : "—"}
              </p>
              <p className="text-[15px] text-fg-muted">
                {t("de", "of")} <span className="money">{formatMoney(goal.targetCents, goal.currency, { locale })}</span>
              </p>
            </div>
          </div>

          {!archived && progress?.reached && (
            <p className="rounded-card bg-success/12 p-4 text-[15px] text-success-fg">
              <strong className="font-semibold">{t("¡Objetivo conseguido!", "Goal reached!")}</strong>{" "}
              {progress.overCents > 0 &&
                `${t(`Llevas ${formatMoney(progress.overCents, goal.currency, { locale })} de más.`, `You have ${formatMoney(progress.overCents, goal.currency, { locale })} extra.`)} `}
              {t("Cuando uses el dinero, archívalo para que deje de estar apartado.", "Once you use the money, archive it so it's no longer set aside.")}
            </p>
          )}

          {source.kind === "missing-account" && (
            <div className="flex flex-col items-start gap-3 rounded-card bg-warning/14 p-4 text-[15px] text-warning-fg">
              <p>
                {t(
                  "La cuenta que hacía de avance ya no existe, así que no sabemos cuánto llevas. Elige otra o pasa a apartar a mano.",
                  "The account this goal followed no longer exists, so we can't tell how much you have. Choose another one, or set money aside yourself.",
                )}
              </p>
              <Button size="sm" variant="secondary" onClick={() => show("edit")}>
                {t("Elegir cómo avanza", "Choose how it grows")}
              </Button>
            </div>
          )}

          {manual && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={() => show("add")}>
                  {t("Apartar", "Set aside")}
                </Button>
                <Button variant="secondary" leftIcon={<Minus strokeWidth={2.6} />} disabled={!progress?.savedCents} onClick={() => show("withdraw")}>
                  {t("Retirar", "Withdraw")}
                </Button>
              </div>
              <p className="max-w-prose text-sm text-fg-muted">
                {t(
                  "Es una reserva sobre el dinero que ya tienes: no crea gastos, no cambia el saldo de tus cuentas y no se suma a tu patrimonio.",
                  "It's a reserve on the money you already have: it doesn't add expenses, change your account balances or add to your net worth.",
                )}
              </p>
            </>
          )}
        </Card>

        {!archived && progress && !progress.reached && <Outlook goal={goal} progress={progress} />}

        {source.kind === "account" && !archived && <AccountShareCard account={source.account} goal={goal} queue={queue} />}

        {accountId === null && <History goalId={goal.id} contributions={contributions} currency={goal.currency} editable={manual} />}
      </div>

      {!archived && (
        <GoalSheet
          key={`edit-${sheet.key}`}
          open={sheet.open === "edit"}
          onClose={close}
          goal={{ ...goal, accountId, contributionCount: contributions.length }}
          accounts={accounts}
          baseCurrency={baseCurrency}
          today={today}
          count={0}
          onDeleted={toList}
        />
      )}
      {manual && (
        <ContributionSheet
          key={`move-${sheet.key}`}
          open={sheet.open === "add" || sheet.open === "withdraw"}
          onClose={close}
          goal={goal}
          kind={sheet.open === "withdraw" ? "withdraw" : "add"}
          savedCents={progress?.savedCents ?? 0}
          today={today}
        />
      )}
      <DeleteGoalDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} loading={busy} onConfirm={() => run(deleteGoal(goal.id), t("Objetivo eliminado", "Goal deleted"), toList)} />
      {goal.celebrate && <GoalCelebration key={goal.id} goal={goal} />}
    </>
  );
}

// ───────────────────────── Lo que falta y cuándo ─────────────────────────

function Outlook({ goal, progress }: { goal: GoalView; progress: GoalProgress }) {
  const { t, locale } = useI18n();
  const amount = (cents: number) => formatMoney(cents, goal.currency, { locale });
  const linked = goal.source.kind === "account";
  const date = (iso: string) => formatDate(iso, "medium", locale);

  const need = ((): { value: string; text: string } => {
    const { plan } = progress;
    switch (plan.kind) {
      case "none":
        return { value: "—", text: t("Ponle una fecha límite y te decimos cuánto necesitas al mes.", "Add a deadline and we'll tell you how much you need each month.") };
      case "past":
        return {
          value: "—",
          text: t(
            `La fecha pasó hace ${plan.daysLate} ${plan.daysLate === 1 ? "día" : "días"}. Pon otra para recalcularlo.`,
            `The date passed ${plan.daysLate} ${plan.daysLate === 1 ? "day" : "days"} ago. Set a new one to recalculate.`,
          ),
        };
      case "soon":
        return {
          value: plan.daysLeft === 0 ? t("Es hoy", "It's today") : t(`${plan.daysLeft} ${plan.daysLeft === 1 ? "día" : "días"}`, `${plan.daysLeft} ${plan.daysLeft === 1 ? "day" : "days"}`),
          text: t("Queda menos de un mes: necesitas todo lo que falta antes de la fecha.", "Less than a month left: you need everything that's missing before the date."),
        };
      case "monthly":
        return {
          value: t(`${amount(plan.monthlyCents)} al mes`, `${amount(plan.monthlyCents)} a month`),
          text: linked ? t("Es lo que tiene que crecer la cuenta.", "That's how much the account has to grow.") : t("Es lo que tendrías que apartar.", "That's how much you'd have to set aside."),
        };
    }
  })();

  const estimate = ((): { value: string; text: string; late?: boolean } => {
    const f = progress.forecast;
    const pace = "monthlyCents" in f ? t(`Llevas un ritmo de ${amount(f.monthlyCents)} al mes en los últimos ${f.days} días.`, `Your pace is ${amount(f.monthlyCents)} a month over the last ${f.days} days.`) : "";
    switch (f.kind) {
      case "date": {
        const late = f.lateDays !== null && f.lateDays > 0;
        const verdict =
          f.lateDays === null
            ? ""
            : late
              ? t(`Llegarías ${f.lateDays} ${f.lateDays === 1 ? "día" : "días"} tarde.`, `You'd be ${f.lateDays} ${f.lateDays === 1 ? "day" : "days"} late.`)
              : t("Llegas a tiempo.", "You're on time.");
        return { value: date(f.date), text: [verdict, pace].filter(Boolean).join(" "), late };
      }
      case "stalled":
        return {
          value: t("Sin avance", "No progress"),
          text: linked
            ? t(`La cuenta no ha crecido en los últimos ${f.days} días.`, `The account hasn't grown in the last ${f.days} days.`)
            : t(`Lo apartado no ha crecido en los últimos ${f.days} días.`, `What you've set aside hasn't grown in the last ${f.days} days.`),
        };
      case "far":
        return { value: t("Más de 50 años", "Over 50 years"), text: pace };
      default:
        return {
          value: t("Aún no se sabe", "Not known yet"),
          text: linked
            ? t(`Hacen falta al menos ${PACE_MIN_DAYS} días de movimientos en la cuenta para calcularlo.`, `We need at least ${PACE_MIN_DAYS} days of transactions in the account to work it out.`)
            : t(`Hacen falta aportaciones en días distintos y al menos ${PACE_MIN_DAYS} días desde la primera.`, `We need contributions on different days and at least ${PACE_MIN_DAYS} days since the first one.`),
        };
    }
  })();

  const account = goal.source.kind === "account" ? goal.source.account : null;
  const extra = account && [
    account.balanceCents < 0 ? t(`La cuenta está en negativo (${amount(account.balanceCents)}): antes hay que cubrirlo.`, `The account is overdrawn (${amount(account.balanceCents)}), so that has to be covered first.`) : null,
    account.aheadMissingCents > 0
      ? t(`Antes se llenan otros objetivos de esta cuenta, a los que faltan ${amount(account.aheadMissingCents)}.`, `Other goals on this account come first, and they still need ${amount(account.aheadMissingCents)}.`)
      : null,
  ].filter(Boolean);

  return (
    <Card as="section" aria-label={t("Lo que falta", "What's left")} className="flex flex-col gap-4">
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Figure label={t("Te falta", "Still to go")} value={amount(progress.missingCents)} />
        <Figure label={t("Para llegar a tiempo", "To get there on time")} value={need.value} text={need.text} />
        <Figure label={t("Fecha estimada", "Estimated date")} value={estimate.value} text={estimate.text} tone={estimate.late ? "text-warning-fg" : undefined} />
      </dl>
      {extra && extra.length > 0 && <p className="text-sm text-fg-muted">{extra.join(" ")}</p>}
    </Card>
  );
}

function Figure({ label, value, text, tone }: { label: string; value: string; text?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-card bg-surface-sunken p-4">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className={cn("money mt-1 text-lg font-bold [overflow-wrap:anywhere]", tone ?? "text-fg")}>{value}</dd>
      {text && <dd className="mt-1 text-sm text-fg-muted">{text}</dd>}
    </div>
  );
}

// ───────────────────────── Con una cuenta ─────────────────────────

function AccountShareCard({ account, goal, queue }: { account: GoalAccount; goal: GoalView; queue: GoalView[] }) {
  const { t, locale } = useI18n();
  const amount = (cents: number) => formatMoney(cents, goal.currency, { locale, trimZeros: true });
  const shared = queue.length > 1;
  const freeCents = Math.max(0, account.balanceCents) - queue.reduce((total, g) => total + (g.progress?.savedCents ?? 0), 0);
  return (
    <Card as="section" aria-labelledby="objetivo-cuenta" className="flex flex-col gap-4">
      <h2 id="objetivo-cuenta" className="text-xl font-bold">
        {shared ? t("Reparto de la cuenta", "How the account is shared") : t("Cuenta vinculada", "Linked account")}
      </h2>
      <Link
        href={`${routes.accounts}/${encodeURIComponent(account.id)}`}
        className="-mx-2 flex min-h-[56px] items-center gap-3 rounded-btn px-2 py-1.5 transition-colors hover:bg-surface-sunken/70"
      >
        <AccountTile account={account} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-fg">{account.name}</span>
          <span className="block text-sm text-fg-muted">{t("Saldo hoy", "Balance today")}</span>
        </span>
        <span className={cn("money shrink-0 text-[15px] font-bold", account.balanceCents < 0 ? "text-danger-fg" : "text-fg")}>{amount(account.balanceCents)}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
      </Link>
      <p className="max-w-prose text-sm text-fg-muted">
        {shared
          ? t(
              "Varios objetivos usan esta cuenta, y cada euro cuenta en uno solo. El saldo llena primero el de la fecha más próxima; lo que sobra pasa al siguiente, y los que no tienen fecha van al final.",
              "Several goals use this account, and each euro counts towards only one. The balance fills the one with the closest date first; what's left goes to the next, and goals with no date come last.",
            )
          : t(
              "Su saldo hace de avance y cambia solo con sus movimientos. Si vinculas otro objetivo a esta cuenta, el dinero se reparte entre los dos: no cuenta dos veces.",
              "Its balance is your progress and changes with its transactions. If you link another goal to this account, the money is shared between them: it never counts twice.",
            )}
      </p>
      {shared && (
        <ol className="flex flex-col gap-4">
          {queue.map((item, i) => (
            <li key={item.id} className="flex flex-col gap-2">
              <span className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className={cn("min-w-0 truncate", item.id === goal.id ? "font-bold text-fg" : "text-fg-muted")}>
                  {i + 1}. {item.name}
                </span>
                <span className="money shrink-0 text-sm text-fg-muted">
                  {amount(item.progress?.savedCents ?? 0)} {t("de", "of")} {amount(item.targetCents)}
                </span>
              </span>
              <ProgressBar size="sm" value={(item.progress?.percent ?? 0) / 100} tone={item.progress?.reached ? "success" : "brand"} ariaLabel={t(`Avance de ${item.name}`, `${item.name} progress`)} />
            </li>
          ))}
        </ol>
      )}
      {freeCents > 0 && <p className="text-sm text-fg-muted">{t(`Quedan ${amount(freeCents)} libres en la cuenta.`, `${amount(freeCents)} in the account is still free.`)}</p>}
    </Card>
  );
}

// ───────────────────────── A mano ─────────────────────────

function History({ goalId, contributions, currency, editable }: { goalId: string; contributions: GoalContribution[]; currency: string; editable: boolean }) {
  const deleteContribution = useAction(deleteContributionAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [removing, setRemoving] = useState<GoalContribution | null>(null);
  const [deleting, setDeleting] = useState(false);
  const shown = all ? contributions : contributions.slice(0, HISTORY_PREVIEW);

  async function remove() {
    if (!removing) return;
    setDeleting(true);
    const result = await deleteContribution(goalId, removing.id);
    setDeleting(false);
    setRemoving(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(t("Apunte eliminado", "Entry deleted"));
    router.refresh();
  }

  return (
    <section aria-labelledby="objetivo-historial" className="flex flex-col gap-3">
      <h2 id="objetivo-historial" className="px-1 text-xl font-bold">
        {t("Historial", "History")}
      </h2>
      {contributions.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong p-5 text-[15px] text-fg-muted">
          {t("Aquí verás cada vez que apartes o retires dinero.", "Every time you set money aside or withdraw it, you'll see it here.")}
        </p>
      ) : (
        <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          {shown.map((c) => (
            <HistoryRow key={c.id} contribution={c}>
              <span className={cn("money shrink-0 text-[15px] font-semibold", c.amountCents > 0 ? "text-success-fg" : "text-fg")}>
                {formatMoney(c.amountCents, currency, { locale, signed: true })}
              </span>
              {editable && (
                <button
                  type="button"
                  onClick={() => setRemoving(c)}
                  aria-label={t(
                    `Eliminar apunte: ${formatMoney(c.amountCents, currency, { locale, signed: true })}, ${formatDate(c.date, "medium", locale)}`,
                    `Delete entry: ${formatMoney(c.amountCents, currency, { locale, signed: true })}, ${formatDate(c.date, "medium", locale)}`,
                  )}
                  className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-danger/10 hover:text-danger-fg"
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              )}
            </HistoryRow>
          ))}
        </ul>
      )}
      {contributions.length > shown.length && (
        <Button variant="secondary" size="sm" className="self-center" onClick={() => setAll(true)}>
          {t(`Ver los ${contributions.length} apuntes`, `Show all ${contributions.length} entries`)}
        </Button>
      )}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        loading={deleting}
        title={t("¿Eliminar este apunte?", "Delete this entry?")}
        description={t("Bórralo solo si te equivocaste al apuntarlo. Si has usado el dinero, retíralo.", "Delete it only if you added it by mistake. If you've used the money, withdraw it instead.")}
        confirmLabel={t("Eliminar", "Delete")}
        tone="danger"
      />
    </section>
  );
}

function HistoryRow({ contribution, children }: { contribution: GoalContribution; children: ReactNode }) {
  const { t, locale } = useI18n();
  const added = contribution.amountCents > 0;
  return (
    <li className="flex min-h-[64px] items-center gap-3 px-4 py-2.5">
      <IconTile icon={added ? <Plus /> : <Minus />} color={added ? "var(--success)" : "var(--fg-muted)"} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{contribution.note || (added ? t("Aportación", "Contribution") : t("Retirada", "Withdrawal"))}</span>
        <span className="block text-sm text-fg-muted">{formatDate(contribution.date, "medium", locale)}</span>
      </span>
      {children}
    </li>
  );
}

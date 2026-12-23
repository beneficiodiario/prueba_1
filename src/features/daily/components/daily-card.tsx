"use client";

import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { ArrowRight, Check, Flame } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Card, ProgressBar, buttonClasses, toast } from "@/components/ui";
import type { AccountOption } from "@/features/accounts/calc";
import type { TransactionDTO } from "@/features/transactions/types";
import type { Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate, parseISODate, type ISODate } from "@/lib/dates";
import { closeDayAction } from "../actions";
import type { CloseResult, DailyView } from "../types";
import { CloseDaySheet } from "./close-day-sheet";
import { TodayGoals } from "./today-goals";

// Solo se descargan al abrirlos: el inicio no carga con el formulario ni con el catálogo.
const TransactionFormSheet = dynamic(() => import("@/features/transactions/components/transaction-form-sheet").then((m) => m.TransactionFormSheet), { ssr: false });
const GoalPickerSheet = dynamic(() => import("./goal-picker-sheet").then((m) => m.GoalPickerSheet), { ssr: false });
const LevelUpSheet = dynamic(() => import("./level-up-sheet").then((m) => m.LevelUpSheet), { ssr: false });

export interface DailyCardProps {
  view: DailyView;
  categories: Category[];
  accounts: AccountOption[];
  currency: string;
  name: string;
}

interface FormTarget {
  date: ISODate;
  transaction: TransactionDTO | null;
}

/** «Tu día»: cerrar el día de ayer con un toque, la racha y las dos metas de hoy. */
export function DailyCard({ view, categories, accounts, currency, name }: DailyCardProps) {
  const { t, locale } = useI18n();
  const [closing, startClosing] = useTransition();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  // Se quedan puestos al cerrarse: así terminan su animación.
  const [formTarget, setFormTarget] = useState<FormTarget | null>(null);
  const [pickerUsed, setPickerUsed] = useState(false);
  const [reward, setReward] = useState<CloseResult | null>(null);

  const openForm = (target: FormTarget) => {
    setFormTarget(target);
    setFormOpen(true);
  };

  const announce = (result: CloseResult) => {
    if (result.gained > 0) {
      toast.success(`+${result.gained} XP`, { description: result.leveledUp && result.frames.length === 0 ? t(`Has subido al nivel ${result.level}.`, `You’ve reached level ${result.level}.`) : undefined });
    }
    for (const { date, xp } of result.revoked) {
      const day = formatDate(date, "day-month", locale);
      toast.info(t(`${xp} XP menos por el ${day}`, `${xp} XP less for ${day}`), {
        description: t("Apareció un gasto de ese día y la meta ya no se cumple.", "An expense from that day turned up, so the goal is no longer met."),
      });
    }
    if (result.frames.length > 0) setReward(result);
  };

  const close = () =>
    startClosing(async () => {
      const result = await closeDayAction(view.today);
      if (!result.ok) {
        toast.error(t("No se ha podido cerrar el día", "We couldn’t close the day"), { description: result.error });
        return;
      }
      setReviewOpen(false);
      announce(result.data);
    });

  if (view.phase === "new") {
    return (
      <Card as="section" aria-labelledby="tu-dia" radius="blob" padding="md" className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
        <div className="min-w-0 flex-1">
          <h2 id="tu-dia" className="text-xl font-bold">
            {t("Dos metas cada día", "Two goals every day")}
          </h2>
          <p className="mt-1.5 max-w-prose text-[15px] text-fg-muted">
            {t(
              "Cada mañana cierras el día anterior y sumas experiencia. Después salen dos metas: una la eliges tú y la otra te la pone Velora.",
              "Each morning you close the day before and earn experience. Then you get two goals: one you choose, and one from Velora.",
            )}
          </p>
        </div>
        <DayButton label={t("Empezar", "Start")} xp={view.gain} onClick={close} busy={closing} className="sm:w-72" />
      </Card>
    );
  }

  const yesterday = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(parseISODate(view.yesterday));
  const streakText =
    view.streak === 0 ? t("Empieza una racha", "Start a streak") : view.streak === 1 ? t("Racha de 1 día", "1-day streak") : t(`Racha de ${view.streak} días`, `${view.streak}-day streak`);

  return (
    <Card as="section" aria-labelledby="tu-dia" radius="blob" padding="md" className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start lg:gap-10">
      <h2 id="tu-dia" className="sr-only">
        {t("Tu día", "Your day")}
      </h2>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 font-display text-lg font-bold text-fg">
            <Flame aria-hidden className={cn("size-5 shrink-0", view.streak > 0 ? "fill-orange-300 text-orange-500" : "text-fg-subtle")} />
            {streakText}
          </p>
          <p className="shrink-0 font-semibold text-brand-fg">{t(`Nivel ${view.level}`, `Level ${view.level}`)}</p>
        </div>
        <div>
          <ProgressBar value={view.progress} size="sm" ariaLabel={t(`Progreso hacia el nivel ${view.level + 1}`, `Progress to level ${view.level + 1}`)} />
          <p className="mt-1.5 text-sm text-fg-muted">{t(`Te faltan ${view.xpToNext} XP para el nivel ${view.level + 1}`, `${view.xpToNext} XP to level ${view.level + 1}`)}</p>
        </div>
        <Week days={view.week} today={view.today} />
      </div>

      {view.phase === "close" ? (
        <div className="flex flex-col gap-2.5 lg:self-center">
          <DayButton label={t(`Cerrar el ${yesterday}`, `Close ${yesterday}`)} xp={view.gain} onClick={() => setReviewOpen(true)} />
          <p className="text-sm text-fg-muted">{t("Al cerrarlo salen las metas de hoy.", "Today’s goals appear once you close it.")}</p>
        </div>
      ) : (
        <TodayGoals
          view={view}
          onEdit={(transaction) => openForm({ date: transaction.date, transaction })}
          onChoose={() => {
            setPickerUsed(true);
            setPickerOpen(true);
          }}
        />
      )}

      {view.phase === "close" ? (
        <CloseDaySheet
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          view={view}
          categories={categories}
          busy={closing}
          onAdd={() => openForm({ date: view.yesterday, transaction: null })}
          onEdit={(transaction) => openForm({ date: transaction.date, transaction })}
          onConfirm={close}
        />
      ) : null}
      {formTarget ? (
        <TransactionFormSheet
          open={formOpen}
          onClose={() => setFormOpen(false)}
          transaction={formTarget.transaction}
          defaultDate={formTarget.date}
          categories={categories}
          accounts={accounts}
          baseCurrency={currency}
        />
      ) : null}
      {pickerUsed && view.phase === "open" ? <GoalPickerSheet open={pickerOpen} onClose={() => setPickerOpen(false)} view={view} currency={currency} /> : null}
      {reward ? <LevelUpSheet result={reward} name={name} onDone={() => setReward(null)} /> : null}
    </Card>
  );
}

function DayButton({ label, xp, onClick, busy = false, className }: { label: string; xp: number; onClick: () => void; busy?: boolean; className?: string }) {
  return (
    <button type="button" onClick={busy ? undefined : onClick} aria-busy={busy || undefined} className={cn(buttonClasses({ size: "lg", fullWidth: true }), "justify-between!", className)}>
      <span className="flex min-w-0 items-center gap-2">
        {label}
        <ArrowRight aria-hidden />
      </span>
      <span className="rounded-pill bg-white/20 px-2.5 py-1 text-sm">+{xp} XP</span>
    </button>
  );
}

function Week({ days, today }: { days: { date: ISODate; entered: boolean }[]; today: ISODate }) {
  const { t, locale } = useI18n();
  const letter = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const full = new Intl.DateTimeFormat(locale, { weekday: "long" });
  return (
    <ol aria-label={t("Días de esta semana", "Days this week")} className="grid grid-cols-7 gap-1 text-center">
      {days.map(({ date, entered }) => {
        const day = parseISODate(date);
        return (
          <li key={date} aria-current={date === today ? "date" : undefined} className="flex flex-col items-center gap-1">
            <span aria-hidden className={cn("text-sm", date === today ? "font-semibold text-fg" : "text-fg-muted")}>
              {letter.format(day)}
            </span>
            <span
              aria-hidden
              className={cn(
                "grid size-8 place-items-center rounded-full transition-colors duration-300 ease-out-quart",
                entered ? "bg-brand-700 text-white" : "bg-surface-sunken",
                date === today && "ring-2 ring-brand-500 ring-offset-2 ring-offset-surface",
              )}
            >
              {entered ? <Check className="size-4" strokeWidth={3} /> : null}
            </span>
            <span className="sr-only">
              {full.format(day)}: {entered ? t("has entrado", "you came in") : date > today ? t("aún no ha llegado", "still to come") : t("sin entrar", "not yet")}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

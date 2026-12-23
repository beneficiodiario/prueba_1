"use client";

import { useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Check, Clock, Minus, Target } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { buttonClasses, toast } from "@/components/ui";
import type { TransactionDTO } from "@/features/transactions/types";
import { cn } from "@/lib/cn";
import { routes } from "@/lib/site";
import { swapVeloraAction } from "../actions";
import type { LiveState } from "../rules";
import type { GoalAction, InProgress, LiveGoal, LivePart } from "../types";

interface TodayGoalsProps {
  view: InProgress;
  onEdit: (transaction: TransactionDTO) => void;
  onChoose: () => void;
}

/** Las dos metas de hoy y cómo va cada una. Nada suma hasta cerrar el día. */
export function TodayGoals({ view, onEdit, onChoose }: TodayGoalsProps) {
  const { t } = useI18n();
  const [swapping, startSwapping] = useTransition();
  const { velora, personal, plan } = view;

  const swap = () =>
    startSwapping(async () => {
      const result = await swapVeloraAction();
      if (!result.ok) toast.error(t("No se ha podido cambiar", "We couldn’t swap it"), { description: result.error });
    });

  return (
    <div className="flex flex-col divide-y divide-line border-t border-line pt-1 lg:border-t-0 lg:pt-0 lg:*:first:pt-0">
      {velora ? (
        <GoalBlock
          title={t("Meta de Velora", "Velora’s goal")}
          goal={velora}
          onEdit={onEdit}
          action={
            velora.canSwap ? (
              <TextButton onClick={swap} busy={swapping} label={t("Cambiar la meta de Velora por otra", "Swap Velora’s goal for another")}>
                {t("Cambiar", "Swap")}
              </TextButton>
            ) : null
          }
        />
      ) : null}

      {personal ? (
        <GoalBlock
          title={t("Tu meta", "Your goal")}
          goal={personal}
          onEdit={onEdit}
          action={
            <TextButton onClick={onChoose} label={t("Cambiar tu meta", "Change your goal")}>
              {t("Cambiar", "Change")}
            </TextButton>
          }
          note={plan?.startsTomorrow ? t(`Mañana cambia a: ${plan.text}`, `Tomorrow it changes to: ${plan.text}`) : undefined}
        />
      ) : plan ? (
        <div className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-normal text-fg-muted">{plan.startsTomorrow ? t("Tu meta, desde mañana", "Your goal, from tomorrow") : t("Tu meta descansa hoy", "Your goal is resting today")}</h3>
            <p className="font-medium text-fg-muted">{plan.text}</p>
          </div>
          <TextButton onClick={onChoose} label={t("Cambiar tu meta", "Change your goal")}>
            {t("Cambiar", "Change")}
          </TextButton>
        </div>
      ) : (
        <div className="flex flex-col gap-2 py-3.5 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
          <div className="min-w-0">
            <h3 className="font-semibold text-fg">{t("Ponte una meta tuya", "Set a goal of your own")}</h3>
            <p className="text-sm text-fg-muted">{t("Se repite los días que marques y da otros 10 XP.", "It repeats on the days you pick and gives another 10 XP.")}</p>
          </div>
          <button type="button" onClick={onChoose} className={cn(buttonClasses({ variant: "soft", size: "sm" }), "shrink-0")}>
            <Target aria-hidden />
            {t("Elegir", "Choose")}
          </button>
        </div>
      )}
      <p className="pt-3 text-sm text-fg-muted">{t("Se cobran mañana, al cerrar el día.", "You collect them tomorrow, when you close the day.")}</p>
    </div>
  );
}

function GoalBlock({ title, goal, action, note, onEdit }: { title: string; goal: LiveGoal; action: ReactNode; note?: string; onEdit: TodayGoalsProps["onEdit"] }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col py-3">
      <div className="flex min-h-9 items-center gap-2">
        <h3 className="mr-auto text-sm font-normal text-fg-muted">{title}</h3>
        {action}
        <span className={cn("font-display font-bold", goal.broken ? "text-fg-muted" : "text-brand-fg")}>+{goal.xp} XP</span>
      </div>
      <ul className="flex flex-col">
        {goal.parts.map((part) => (
          <GoalPartRow key={part.text} part={part} onEdit={onEdit} />
        ))}
      </ul>
      {goal.broken ? (
        <p className="pt-0.5 text-sm text-fg-muted">
          {goal.brokenAt
            ? t(`La compra de ${goal.brokenAt.startsWith("01") ? "la" : "las"} ${goal.brokenAt} la rompe. Suma ${goal.xp}.`, `The ${goal.brokenAt} purchase breaks it. It still adds ${goal.xp}.`)
            : t(`Hoy ya no ha salido. Suma ${goal.xp}.`, `Not today. It still adds ${goal.xp}.`)}
        </p>
      ) : null}
      {note ? <p className="pt-0.5 text-sm text-fg-muted">{note}</p> : null}
    </div>
  );
}

const MARK: Record<LiveState, { icon: ReactNode; className: string }> = {
  done: { icon: <Check strokeWidth={3} />, className: "border-success-fg bg-success-fg text-surface" },
  holding: { icon: <Clock strokeWidth={2.6} />, className: "border-brand-700 bg-brand-700 text-white" },
  broken: { icon: <Minus strokeWidth={3} />, className: "border-fg-subtle bg-fg-subtle text-surface" },
  time: { icon: null, className: "border-warning-fg" },
  todo: { icon: null, className: "border-line-strong" },
  idle: { icon: null, className: "border-line-strong" },
};

function GoalPartRow({ part, onEdit }: { part: LivePart; onEdit: TodayGoalsProps["onEdit"] }) {
  const { t } = useI18n();
  const label: Record<LiveState, string> = {
    done: t("Hecho", "Done"),
    holding: t("Va bien", "On track"),
    broken: t("Ya no ha salido", "Missed"),
    time: t("Falta la hora de una compra", "A purchase has no time"),
    todo: t("Pendiente", "To do"),
    idle: t("Pendiente", "To do"),
  };
  const mark = MARK[part.state];
  return (
    <li className="flex min-h-11 items-center gap-3 py-1.5">
      <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 [&_svg]:size-3.5", mark.className)}>
        {mark.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block font-semibold leading-snug", part.state === "broken" ? "text-fg-muted line-through" : "text-fg")}>{part.text}</span>
        <span className={part.state === "time" ? "block text-sm text-warning-fg" : "sr-only"}>{label[part.state]}</span>
      </span>
      {part.action ? <PartAction action={part.action} onEdit={onEdit} /> : null}
    </li>
  );
}

function PartAction({ action, onEdit }: { action: GoalAction; onEdit: TodayGoalsProps["onEdit"] }) {
  const { t } = useI18n();
  const className = cn(buttonClasses({ variant: "secondary", size: "sm" }), "shrink-0 px-3.5! text-brand-fg!");
  if (action.type === "scan") {
    return (
      <Link href={routes.scan} className={className}>
        {t("Escanear", "Scan")}
      </Link>
    );
  }
  if (action.type === "save") {
    return (
      <Link href={routes.accounts} className={className}>
        {t("Apartar", "Save")}
      </Link>
    );
  }
  const label = { time: t("Poner hora", "Add time"), note: t("Anotar", "Add note"), other: t("Completar", "Complete") }[action.missing];
  return (
    <button type="button" className={className} onClick={() => onEdit(action.transaction)}>
      {label}
    </button>
  );
}

function TextButton({ onClick, label, busy = false, children }: { onClick: () => void; label: string; busy?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-busy={busy || undefined}
      onClick={busy ? undefined : onClick}
      className="relative rounded-chip px-2 py-1.5 text-sm font-semibold text-brand-fg underline underline-offset-3 after:absolute after:-inset-1.5 after:content-[''] hover:bg-brand-500/12 aria-busy:opacity-50"
    >
      {children}
    </button>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Check, Search } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Chip, Input, Sheet, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { foldText } from "@/lib/fold";
import { choosePersonalAction } from "../actions";
import { PERSONAL_GROUPS, findPersonalGoal } from "../personal-goals";
import type { GoalNeed } from "../rules";
import { goalText } from "../text";
import type { InProgress } from "../types";

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

interface GoalPickerSheetProps {
  open: boolean;
  onClose: () => void;
  view: InProgress;
  currency: string;
}

/** Elegir la meta propia: primero de la lista cerrada, con buscador, y luego los días en los que cuenta. */
export function GoalPickerSheet(props: GoalPickerSheetProps) {
  // Cada apertura parte de lo que tiene elegido (sin cortar la animación de cierre).
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((s) => s + 1);
  }
  return <GoalPicker key={session} {...props} />;
}

function GoalPicker({ open, onClose, view, currency }: GoalPickerSheetProps) {
  const { t, lang } = useI18n();
  const { plan } = view;
  const [goalId, setGoalId] = useState<string | null>(plan?.goal ?? null);
  const [weekdays, setWeekdays] = useState<number[]>(plan?.weekdays ?? EVERY_DAY);
  const [browsing, setBrowsing] = useState(plan === null);
  const [saving, startSaving] = useTransition();
  const chosen = goalId ? findPersonalGoal(goalId) : null;

  const save = (goal: string | null) =>
    startSaving(async () => {
      const result = await choosePersonalAction({ goal, weekdays });
      if (!result.ok) {
        toast.error(t("No se ha podido guardar", "We couldn’t save it"), { description: result.error });
        return;
      }
      if (goal === null) toast.success(t("Has quitado tu meta", "Your goal has been removed"));
      else if (result.data.startsTomorrow) toast.success(t("Guardada. Cuenta desde mañana", "Saved. It counts from tomorrow"));
      else toast.success(t("Guardada. Ya cuenta", "Saved. It counts from now"));
      onClose();
    });

  if (browsing || !chosen) {
    return (
      <Sheet open={open} onClose={onClose} size="lg" title={t("Elige tu meta", "Choose your goal")} className="h-[92dvh] sm:h-[80dvh]">
        <GoalList
          currency={currency}
          has={view.has}
          selected={goalId}
          onSelect={(id) => {
            setGoalId(id);
            setBrowsing(false);
          }}
        />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      title={t("Tu meta", "Your goal")}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button size="lg" fullWidth loading={saving} disabled={weekdays.length === 0} onClick={() => save(chosen.id)}>
            {t("Guardar", "Save")}
          </Button>
          {plan ? (
            <Button size="lg" variant="ghost-danger" fullWidth disabled={saving} onClick={() => save(null)}>
              {t("Quitar mi meta", "Remove my goal")}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-start gap-2">
          <p className="font-display text-2xl font-bold leading-tight text-brand-fg">{goalText(chosen.text, lang, currency)}</p>
          <Button variant="secondary" size="sm" onClick={() => setBrowsing(true)}>
            {t("Elegir otra", "Choose another")}
          </Button>
        </div>
        <Weekdays value={weekdays} onChange={setWeekdays} />
        <p className="text-sm text-fg-muted">
          {t(
            "No cuentan nunca la salud, la vivienda, la luz, los seguros, los impuestos, los estudios, las suscripciones ni los cargos domiciliados.",
            "Health, housing, utilities, insurance, taxes, education, subscriptions and direct debits never count.",
          )}
        </p>
      </div>
    </Sheet>
  );
}

function Weekdays({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  const { t, locale } = useI18n();
  const letter = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const full = new Intl.DateTimeFormat(locale, { weekday: "long" });
  const hint =
    value.length === 0
      ? t("Marca al menos uno.", "Pick at least one.")
      : value.length === EVERY_DAY.length
        ? t("Quita los que quieras descansar.", "Turn off the days you want to rest.")
        : t("Los demás descansas.", "You rest on the others.");
  return (
    <fieldset>
      <legend className="font-semibold text-fg">{t("Días en los que cuenta", "Days it counts on")}</legend>
      <p className="mt-0.5 text-sm text-fg-muted">{hint}</p>
      <div className="mt-3 grid max-w-sm grid-cols-7 gap-1.5">
        {EVERY_DAY.map((weekday) => {
          // El 1 de enero de 2024 fue lunes.
          const day = new Date(2024, 0, weekday);
          const active = value.includes(weekday);
          return (
            <button
              key={weekday}
              type="button"
              aria-pressed={active}
              aria-label={full.format(day)}
              onClick={() => onChange(active ? value.filter((d) => d !== weekday) : [...value, weekday].sort())}
              className={cn(
                "aspect-square w-full rounded-full border font-semibold transition-[background-color,border-color,color,transform] duration-200 ease-out-quart active:scale-95",
                active ? "border-brand-700 bg-brand-700 text-white" : "border-line-strong text-fg-muted hover:text-fg",
              )}
            >
              {letter.format(day)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function GoalList({ currency, has, selected, onSelect }: { currency: string; has: readonly GoalNeed[]; selected: string | null; onSelect: (id: string) => void }) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [groupId, setGroupId] = useState<string | null>(null);
  const words = foldText(query).split(/\s+/).filter(Boolean);

  const groups = PERSONAL_GROUPS.filter((g) => groupId === null || g.id === groupId)
    .map((group) => ({
      ...group,
      goals: group.goals
        .map((goal) => ({ ...goal, label: goalText(goal.text, lang, currency) }))
        .filter((goal) => {
          const haystack = foldText(`${goal.label} ${group.title[lang]} ${goal.words}`);
          return words.every((word) => haystack.includes(word));
        }),
    }))
    .filter((group) => group.goals.length > 0);

  const missing = (need: GoalNeed | undefined): string | null => {
    if (!need || has.includes(need)) return null;
    if (need === "savings") return t("Necesitas una cuenta de ahorro y otra desde la que pasar dinero", "You need a savings account and another to move money from");
    if (need === "accounts") return t("Necesitas tener alguna cuenta", "You need to have an account");
    if (need === "budget") return t("Necesitas tener algún presupuesto", "You need to have a budget");
    return null;
  };

  return (
    <div className="flex flex-col gap-3">
      <Input
        type="search"
        leftIcon={<Search aria-hidden />}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("Busca: café, noche, ropa", "Search: coffee, night, clothes")}
        aria-label={t("Buscar una meta", "Search for a goal")}
        autoComplete="off"
      />
      <div role="group" aria-label={t("Grupos", "Groups")} className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip selected={groupId === null} onClick={() => setGroupId(null)}>
          {t("Todas", "All")}
        </Chip>
        {PERSONAL_GROUPS.map((group) => (
          <Chip key={group.id} selected={groupId === group.id} onClick={() => setGroupId(groupId === group.id ? null : group.id)}>
            {group.title[lang]}
          </Chip>
        ))}
      </div>
      {groups.length === 0 ? (
        <p role="status" className="py-6 text-fg-muted">
          {t("Ninguna con esas palabras. Prueba con «café», «noche» o «ropa».", "None with those words. Try “coffee”, “night” or “clothes”.")}
        </p>
      ) : null}
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`metas-${group.id}`}>
          <h3 id={`metas-${group.id}`} className="pb-1 pt-2 text-sm font-semibold text-fg-muted">
            {group.title[lang]}
          </h3>
          <ul className="-mx-2.5">
            {group.goals.map((goal) => {
              const blocked = missing(goal.needs);
              const active = goal.id === selected;
              return (
                <li key={goal.id}>
                  <button
                    type="button"
                    disabled={blocked !== null}
                    aria-pressed={active}
                    onClick={() => onSelect(goal.id)}
                    className={cn("flex min-h-12 w-full items-center gap-3 rounded-card px-2.5 py-2 text-left transition-colors", active ? "bg-brand-500/12 font-semibold" : "enabled:hover:bg-surface-sunken")}
                  >
                    <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", active ? "border-brand-700 bg-brand-700 text-white" : "border-line-strong", blocked && "opacity-50")}>
                      {active ? <Check className="size-3.5" strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block leading-snug", blocked ? "text-fg-muted" : "text-fg")}>{goal.label}</span>
                      {blocked ? <span className="block text-sm text-fg-muted">{blocked}</span> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

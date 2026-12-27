"use client";

import { useState } from "react";
import Link from "@/components/host/link";
import { useRouter } from "@/components/host/navigation";
import { Plus, Target } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDate, dateInTimeZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { GoalView } from "../calc";
import type { GoalAccountOption, GoalsOverview } from "../service";
import { GoalCelebration } from "./celebration";
import { GoalSummary, GoalTile } from "./goal-card";
import { GoalSheet } from "./goal-sheet";

export interface GoalsViewProps extends GoalsOverview {
  accounts: GoalAccountOption[];
  baseCurrency: string;
  today: string;
}

const goalHref = (id: string) => `${routes.goals}/${encodeURIComponent(id)}`;

export function GoalsView({ active, archived, savedCents, targetCents, approximate, accounts, baseCurrency, today }: GoalsViewProps) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const router = useRouter();
  const [sheet, setSheet] = useState({ open: false, key: 0 });
  const create = () => setSheet((s) => ({ open: true, key: s.key + 1 }));
  const celebrating = active.find((g) => g.celebrate);
  const amount = (cents: number) => formatMoney(cents, baseCurrency, { locale, trimZeros: true });

  return (
    <>
      <PageHeader
        title={t("Objetivos", "Goals")}
        subtitle={t("Para qué ahorras, cuánto llevas y cuándo llegarás", "What you're saving for, how much you have and when you'll get there")}
        actions={
          active.length > 0 ? (
            <Button size="sm" leftIcon={<Plus strokeWidth={2.6} />} onClick={create}>
              {t("Nuevo", "New")}
            </Button>
          ) : undefined
        }
      />

      {active.length === 0 ? (
        <EmptyState
          icon={<Target />}
          title={archived.length > 0 ? t("Ningún objetivo en marcha", "No goals in progress") : t("Sin objetivos todavía", "No goals yet")}
          description={t(
            "Ponle nombre y cifra a lo que quieres conseguir. Aparta dinero a mano o deja que avance con el saldo de una cuenta.",
            "Put a name and a figure to what you want. Set money aside yourself, or let it follow an account balance.",
          )}
          action={
            <Button leftIcon={<Plus strokeWidth={2.6} />} onClick={create}>
              {archived.length > 0 ? t("Crear un objetivo", "Create a goal") : t("Crear el primero", "Create your first")}
            </Button>
          }
          className="rounded-card border border-dashed border-line-strong"
        />
      ) : (
        <div className="flex flex-col gap-5">
          <Card variant="brand" radius="blob">
            <p className="text-[15px] font-medium text-white/95">{t("Apartado para tus objetivos", "Set aside for your goals")}</p>
            <p className="money mt-1 text-[clamp(2rem,9vw,3rem)] font-extrabold leading-tight [overflow-wrap:anywhere]">
              {formatMoney(savedCents, baseCurrency, { locale })}
            </p>
            <p className="mt-1 text-[15px] text-white/95">{t(`de ${amount(targetCents)}`, `of ${amount(targetCents)}`)}</p>
            <p className="mt-3 max-w-prose text-[13px] text-white/95">
              {t(
                "Es parte del dinero que ya tienes: no cuenta como gasto ni se suma a tu patrimonio.",
                "It's part of the money you already have: it doesn't count as an expense or add to your net worth.",
              )}
              {approximate && ` ${t("Falta algún tipo de cambio: el total es aproximado.", "An exchange rate is missing, so the total is approximate.")}`}
            </p>
          </Card>

          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label={t("Tus objetivos", "Your goals")}>
            {active.map((goal) => (
              <li key={goal.id} className="min-w-0">
                <Link href={goalHref(goal.id)} className="block h-full">
                  <Card interactive padding="sm" className="h-full">
                    <GoalSummary goal={goal} i18n={i18n} showSource />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {archived.length > 0 && (
        <section aria-labelledby="objetivos-archivados" className="mt-8 flex flex-col gap-3">
          <h2 id="objetivos-archivados" className="px-1 text-xl font-bold">
            {t("Archivados", "Archived")}
          </h2>
          <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
            {archived.map((goal) => (
              <li key={goal.id}>
                <ArchivedRow goal={goal} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <GoalSheet
        key={sheet.key}
        open={sheet.open}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        goal={null}
        accounts={accounts}
        baseCurrency={baseCurrency}
        today={today}
        count={active.length + archived.length}
        onCreated={(id) => router.push(goalHref(id))}
      />
      {celebrating && <GoalCelebration key={celebrating.id} goal={celebrating} />}
    </>
  );
}

function ArchivedRow({ goal }: { goal: GoalView }) {
  const { t, locale } = useI18n();
  const amount = (cents: number) => formatMoney(cents, goal.currency, { locale, trimZeros: true });
  const archivedOn = formatDate(dateInTimeZone(new Date(goal.archivedAt ?? 0)), "medium", locale);
  return (
    <Link href={goalHref(goal.id)} className="flex min-h-[64px] items-center gap-3 px-4 py-2.5 transition-colors duration-200 hover:bg-surface-sunken/70 focus-visible:-outline-offset-2">
      <GoalTile goal={goal} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-fg">{goal.name}</span>
        <span className="block text-sm text-fg-muted">
          {goal.progress?.reached ? t("Conseguido", "Reached") : t("Sin completar", "Not completed")} · {archivedOn}
        </span>
      </span>
      <span className="money shrink-0 text-right text-[15px] font-semibold text-fg">
        {amount(goal.progress?.savedCents ?? 0)}
        <span className="block text-xs font-normal text-fg-subtle">{t(`de ${amount(goal.targetCents)}`, `of ${amount(goal.targetCents)}`)}</span>
      </span>
    </Link>
  );
}

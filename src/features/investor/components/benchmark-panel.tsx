"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Scale } from "lucide-react";
import { AreaChart } from "@/components/charts";
import { useI18n } from "@/components/i18n/provider";
import { Card, EmptyState, Field, Money, SegmentedControl, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { BENCHMARKS, type Benchmark } from "../benchmark";
import type { BenchmarkView, CompareRange } from "../server";
import { toolUrl } from "../tools";
import { Notes, Notice, Stat } from "./bits";

export function BenchmarkPanel({ view, benchmarkId, range }: { view: BenchmarkView | "sin-datos" | null; benchmarkId: Benchmark["id"]; range: CompareRange }) {
  const { t, lang, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const benchmark = BENCHMARKS.find((b) => b.id === benchmarkId) ?? BENCHMARKS[0];
  const name = benchmark.name[lang];
  const go = (next: { id?: string; range?: CompareRange }) =>
    startTransition(() => router.replace(`${toolUrl("indice")}&con=${next.id ?? benchmark.id}&periodo=${next.range ?? range}`, { scroll: false }));

  if (view === null) {
    return (
      <Card padding="lg">
        <EmptyState
          icon={<Scale />}
          title={t("Aún no hay nada que comparar", "Nothing to compare yet")}
          description={t("Apunta tu primera inversión y verás cómo te habría ido poniendo lo mismo en un índice.", "Add your first investment and you’ll see how the same money would have done in an index.")}
        />
      </Card>
    );
  }

  const last = typeof view === "object" ? view.points.at(-1) : undefined;
  const difference = last ? last.portfolioCents - last.benchmarkCents : 0;
  const currency = typeof view === "object" ? view.baseCurrency : "EUR";
  const money = (cents: number) => formatMoney(Math.round(cents), currency, { locale });
  const axisDate = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("Comparar con", "Compare with")} className="min-w-[200px] flex-1">
            <Select value={benchmark.id} onChange={(e) => go({ id: e.target.value })}>
              {BENCHMARKS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name[lang]}
                </option>
              ))}
            </Select>
          </Field>
          <SegmentedControl
            ariaLabel={t("Periodo", "Period")}
            options={[
              { value: "1Y", label: t("1 año", "1 year") },
              { value: "MAX", label: t("Desde el principio", "Since the start") },
            ]}
            value={range}
            onChange={(value) => go({ range: value })}
          />
        </div>

        {view === "sin-datos" || !last ? (
          <Notice tone="neutral">
            {t(
              `No tenemos precios de ${name} desde tan atrás, o la fuente no responde ahora mismo. Prueba con otro índice o con el último año.`,
              `We don’t have ${name} prices going back that far, or the source isn’t responding right now. Try another index or the last year.`,
            )}
          </Notice>
        ) : (
          <div className={cn("flex flex-col gap-5 transition-opacity duration-150", pending && "opacity-50")} aria-busy={pending}>
            <div>
              <p className="text-sm text-fg-muted">
                {difference === 0
                  ? t(`Vas igual que con ${name}`, `You’re level with ${name}`)
                  : difference > 0
                    ? t(`Tienes más que si lo hubieras puesto en ${name}`, `You have more than if you’d put it in ${name}`)
                    : t(`Tienes menos que si lo hubieras puesto en ${name}`, `You have less than if you’d put it in ${name}`)}
              </p>
              <Money cents={difference} currency={currency} signed colored className="mt-1 block text-[40px] font-extrabold leading-none tracking-[-0.04em]" />
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
              <Stat label={t("Tu cartera", "Your portfolio")}>{money(last.portfolioCents)}</Stat>
              <Stat label={name}>{money(last.benchmarkCents)}</Stat>
              <Stat
                label={range === "MAX" ? t("Has puesto", "You’ve put in") : t("Punto de partida", "Starting point")}
                note={range === "MAX" ? t("descontando lo que has sacado", "less what you’ve taken out") : t("lo que valía más lo que has añadido", "its value plus what you’ve added")}
              >
                {money(view.netContributedCents)}
              </Stat>
            </dl>
            <AreaChart
              data={view.points.map((p) => ({
                label: formatDate(p.date, "medium", locale),
                axisLabel: axisDate.format(new Date(`${p.date}T00:00:00Z`)),
                value: p.portfolioCents,
                compare: p.benchmarkCents,
              }))}
              compareLabels={{ value: t("Tu cartera", "Your portfolio"), compare: name }}
              formatValue={(cents) => formatMoney(Math.round(cents), currency, { locale, trimZeros: true })}
              height={240}
              ariaLabel={t(`Tu cartera frente a ${name}`, `Your portfolio against ${name}`)}
            />
          </div>
        )}
      </Card>

      {typeof view === "object" && view.exhaustedOn && (
        <Notice>
          {t(
            `El ${formatDate(view.exhaustedOn, "medium", locale)} sacaste más de lo que habría habido en ${name}, así que desde ese día la comparación parte de cero.`,
            `On ${formatDate(view.exhaustedOn, "medium", locale)} you took out more than there would have been in ${name}, so from that day the comparison starts from zero.`,
          )}
        </Notice>
      )}
      {typeof view === "object" && view.dividendsMissing && (
        <Notice>
          {t(
            "No hemos podido saber si alguna de tus inversiones ha pagado dividendos. Si los pagó, tu cartera va mejor de lo que se ve aquí.",
            "We couldn’t tell whether one of your investments has paid dividends. If it has, your portfolio is doing better than shown here.",
          )}
        </Notice>
      )}
      {typeof view === "object" && view.stale && <Notice>{t("Falta algún precio reciente: la comparación puede no estar al día.", "Some recent prices are missing: the comparison may be out of date.")}</Notice>}

      <Notes>
        <p>
          {t(
            `Mete en ${name} las mismas cantidades que has puesto y sacado tú, los mismos días. ${benchmark.source.es}`,
            `It puts the same amounts you added and withdrew into ${name}, on the same days. ${benchmark.source.en}`,
          )}
        </p>
        {typeof view === "object" && view.dividendsCents > 0 && (
          <p>
            {t(
              `Has cobrado ${money(view.dividendsCents)} brutos en dividendos e intereses. No están en el valor de tu cartera, así que los sacamos también del índice, el mismo día.`,
              `You’ve received ${money(view.dividendsCents)} gross in dividends and interest. They aren’t part of your portfolio’s value, so we take them out of the index too, on the same day.`,
            )}
          </p>
        )}
        <p>{t("Tus comisiones sí cuentan; al índice no se le resta ninguna. Lo que pasó no dice lo que pasará.", "Your fees are included; none are taken from the index. Past results don’t tell you what will happen.")}</p>
      </Notes>
    </div>
  );
}

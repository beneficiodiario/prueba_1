import type { Metadata } from "next";
import { toAccountOption } from "@/features/accounts/calc";
import { RulesView } from "@/features/rules/components/rules-view";
import { loadRulesPage } from "@/features/rules/server/rules";
import { ruleFromTransaction } from "@/features/rules/suggest";
import { toTagOption } from "@/features/rules/types";
import { firstParam } from "@/features/transactions/period";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Reglas y etiquetas", "Rules and tags") };
}

export default async function RulesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, sp] = await Promise.all([requireUser(), searchParams]);
  const { rules, tags, usage, categories, accounts, baseCurrency, lastRun, from } = await loadRulesPage(user.id, firstParam(sp.movimiento));
  return (
    <RulesView
      rules={rules}
      tags={tags.map(toTagOption)}
      usage={usage}
      categories={categories}
      accounts={accounts.map(toAccountOption)}
      baseCurrency={baseCurrency}
      lastRun={lastRun}
      draft={from ? ruleFromTransaction(from) : null}
      tab={firstParam(sp.ver) === "etiquetas" ? "etiquetas" : "reglas"}
    />
  );
}

"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { routes } from "@/lib/site";
import type { SharedAccountSummary } from "../sharing";
import { AccountTile } from "./account-tile";

/** Cuentas de otras personas a las que se ha unido. Sin ninguna no pinta nada. */
export function SharedAccountsList({ accounts, className }: { accounts: SharedAccountSummary[]; className?: string }) {
  const { t, locale } = useI18n();
  if (accounts.length === 0) return null;
  return (
    <section aria-labelledby="compartidas" className={cn("flex flex-col gap-3", className)}>
      <div>
        <h2 id="compartidas" className="text-xl font-bold">
          {t("Compartidas contigo", "Shared with you")}
        </h2>
        <p className="text-sm text-fg-muted">{t("Van aparte: no suman en tu total.", "Kept separate: they don't count towards your total.")}</p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {accounts.map((account) => (
          <li key={account.id} className="min-w-0">
            <Link href={`${routes.sharedAccounts}/${encodeURIComponent(account.id)}`} className="block h-full">
              <Card interactive padding="sm" className="flex h-full items-center gap-3">
                <AccountTile account={account} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{account.name}</span>
                  <span className="block truncate text-sm text-fg-muted">
                    {account.ownerName ? t(`Con ${account.ownerName}`, `With ${account.ownerName}`) : t("Compartida", "Shared")}
                  </span>
                </span>
                <span className={cn("money shrink-0 text-right text-lg font-bold", account.balanceCents < 0 ? "text-danger-fg" : "text-fg")}>
                  {formatMoney(account.balanceCents, account.currency, { locale })}
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-subtle" />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { Banknote, CreditCard, Landmark, PiggyBank, Wallet, type LucideIcon } from "lucide-react";
import { IconTile } from "@/components/ui";
import type { MoneyAccount, MoneyAccountKind } from "@/lib/db/schema";

const ICONS: Record<MoneyAccountKind, LucideIcon> = {
  bank: Landmark,
  savings: PiggyBank,
  cash: Banknote,
  card: CreditCard,
  other: Wallet,
};

/** Icono de una cuenta según su tipo, con su color. */
export function AccountTile({ account }: { account: Pick<MoneyAccount, "kind" | "color"> }) {
  const Icon = ICONS[account.kind];
  return <IconTile icon={<Icon />} color={account.color} />;
}

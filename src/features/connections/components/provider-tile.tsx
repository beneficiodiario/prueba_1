import { Bitcoin, ChartCandlestick, PiggyBank } from "lucide-react";
import { IconTile } from "@/components/ui";
import type { ConnectionProvider } from "@/lib/db/schema";

const ICONS: Record<ConnectionProvider, typeof Bitcoin> = {
  ibkr: ChartCandlestick,
  trading212: ChartCandlestick,
  indexa: PiggyBank,
  bitvavo: Bitcoin,
  bit2me: Bitcoin,
};

export function ProviderTile({ provider }: { provider: ConnectionProvider }) {
  const Icon = ICONS[provider];
  return <IconTile icon={<Icon />} />;
}

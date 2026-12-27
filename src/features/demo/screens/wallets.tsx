import { useState } from "react";
import { sampleWallets } from "@/features/onboarding/sample-portfolio";
import { WalletsScreen as Wallets } from "@/features/wallets/wallets-screen";
import type { ScreenProps } from "./types";

export default function WalletsScreen({ state }: ScreenProps) {
  const [now] = useState(Date.now);
  return <Wallets initial={sampleWallets(state, now)} />;
}

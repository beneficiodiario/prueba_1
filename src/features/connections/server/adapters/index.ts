import "server-only";
import type { ConnectionProvider } from "@/lib/db/schema";
import { bit2me } from "./bit2me";
import { bitvavo } from "./bitvavo";
import { ibkr } from "./ibkr";
import { indexa } from "./indexa";
import { trading212 } from "./trading212";
import type { Adapter } from "./types";

export const adapters: Record<ConnectionProvider, Adapter> = { ibkr, trading212, indexa, bitvavo, bit2me };
export type { Adapter, Page, Secrets } from "./types";

import { getWallets, syncWallet } from "@/features/wallets/service";
import { handleApi } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

/** Lectura de cadena (hasta 45 s) + guardado + precios. */
export const maxDuration = 60;

type Ctx ={ params: Promise<{ id: string }> };

/** Vuelve a leer el saldo de una wallet en su cadena. */
export const POST = handleApi<Ctx>(async (_request, ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  await assertRateLimit(`wallets-sync:${user.id}`, { limit: 40, windowMs: 10 * 60_000 });
  const result = await syncWallet(user.id, id);
  const { baseCurrency } = await getUserSettings(user.id);
  return { ...(await getWallets(user.id, baseCurrency)), sync: result };
});

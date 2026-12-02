import { getWallets, removeWallet, renameWallet } from "@/features/wallets/service";
import { handleApi, readJsonBody } from "@/server/api";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

type Ctx = { params: Promise<{ id: string }> };

/** Cambia el nombre de una wallet. Body: { label }. */
export const PATCH = handleApi<Ctx>(async (request, ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  await renameWallet(user.id, id, (body as { label?: unknown } | null)?.label);
  const { baseCurrency } = await getUserSettings(user.id);
  return getWallets(user.id, baseCurrency);
});

/** Deja de seguir una wallet (borra también sus saldos guardados). */
export const DELETE = handleApi<Ctx>(async (_request, ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  await removeWallet(user.id, id);
  const { baseCurrency } = await getUserSettings(user.id);
  return getWallets(user.id, baseCurrency);
});

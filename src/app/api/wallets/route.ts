import { ALL_EVM } from "@/features/wallets/types";
import { addResponse, addWallet, addWalletAllEvm, getWallets } from "@/features/wallets/service";
import { ApiError, handleApi, readJsonBody } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";
import { getUserSettings } from "@/server/settings";

/** Alta = lectura de cadena (hasta 45 s; "todas las EVM" hasta 35 s) + guardado + precios. */
export const maxDuration = 60;

/** Lista de wallets (solo lectura) con su valor en la moneda base. */
export const GET = handleApi(async () => {
  const user = await requireApiUser();
  const { baseCurrency } = await getUserSettings(user.id);
  return getWallets(user.id, baseCurrency);
});

/** Conecta una wallet en modo lectura a partir de su dirección pública o xpub. */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser();
  await assertRateLimit(`wallets-add:${user.id}`, { limit: 20, windowMs: 10 * 60_000 });
  const body = await readJsonBody(request);
  if (!body || typeof body !== "object") throw new ApiError(400, tr("Revisa los datos introducidos.", "Check the details you entered."));
  const { baseCurrency } = await getUserSettings(user.id);
  if ((body as { chain?: unknown }).chain === ALL_EVM) {
    return addResponse(user.id, baseCurrency, await addWalletAllEvm(user.id, body));
  }
  const { wallet } = await addWallet(user.id, body);
  return addResponse(user.id, baseCurrency, { added: [wallet.id] });
});

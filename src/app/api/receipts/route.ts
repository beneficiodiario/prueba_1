import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { readReceiptUpload } from "@/features/receipts/server/upload";
import { listRecentReceipts, saveScannedReceipt } from "@/features/receipts/server/service";
import type { SaveReceiptFields } from "@/features/receipts/schemas";
import { routes } from "@/lib/site";
import { ApiError, handleApi } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

export const runtime = "nodejs";
/** Re-codificar una foto grande puede tardar unos segundos si hay varias en cola. */
export const maxDuration = 60;

/** Tickets recientes del usuario (2 órdenes a Redis). */
export const GET = handleApi(async () => {
  const user = await requireApiUser();
  await assertRateLimit(`receipts:list:${user.id}`, { limit: 120, windowMs: 60_000, shared: false });
  return { receipts: await listRecentReceipts(user.id, 20) };
});

/** Guarda la foto del ticket y crea el gasto (multipart: image + fields JSON). */
export const POST = handleApi(async (request: Request) => {
  const user = await requireApiUser();
  // En Redis (compartido entre instancias): protege la cuota de almacenamiento y de órdenes.
  await assertRateLimit(`receipts:save:${user.id}`, { limit: 30, windowMs: 10 * 60_000 });
  const { image, fields } = await readReceiptUpload(request);
  if (fields === undefined) throw new ApiError(400, tr("Faltan los datos del gasto.", "The expense details are missing."));
  const saved = await saveScannedReceipt(user.id, image, fields as SaveReceiptFields);
  revalidatePath(routes.app);
  revalidatePath(routes.scan);
  revalidatePath(routes.transactions);
  revalidatePath(routes.accounts, "layout");
  return NextResponse.json(saved, { status: 201, headers: { "Cache-Control": "no-store" } });
});

import { revalidatePath } from "next/cache";
import { deleteReceipt } from "@/features/receipts/server/service";
import { routes } from "@/lib/site";
import { handleApi } from "@/server/api";
import { requireApiUser } from "@/server/session";

export const runtime = "nodejs";

/** Borra la foto y el registro del ticket (el gasto se conserva, sin ticket adjunto). */
export const DELETE = handleApi(async (_request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  await deleteReceipt(user.id, id);
  revalidatePath(routes.scan);
  revalidatePath(routes.transactions);
  return { ok: true };
});

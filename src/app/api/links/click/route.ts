import { findInterestLink } from "@/features/links/catalog";
import { countLinkClick } from "@/features/links/clicks";
import { ApiError, handleApi, readJsonBody } from "@/server/api";
import { tr } from "@/server/i18n";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

/**
 * Cuenta un clic en un link de interés. El enlace va en el cuerpo y no en la dirección, para que no
 * quede en los registros técnicos junto a la IP. La sesión solo sirve para que nadie de fuera infle
 * la cuenta: no se guarda, y el límite por persona vive en memoria.
 */
export const POST = handleApi(async (request) => {
  const user = await requireApiUser();
  await assertRateLimit(`links:click:${user.id}`, { limit: 20, windowMs: 10 * 60_000, shared: false });
  const slug = await readJsonBody(request, { maxBytes: 256 });
  if (typeof slug !== "string" || !findInterestLink(slug)) throw new ApiError(404, tr("No existe.", "Not found."));
  await countLinkClick(slug);
});

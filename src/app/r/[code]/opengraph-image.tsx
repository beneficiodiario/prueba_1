import { OG_SIZE, renderInviteOg, withShareImageCache } from "@/features/profile/components/og-cards";
import { loadInvite } from "@/features/profile/public-data";
import { site } from "@/lib/site";

export const alt = `Invitación a ${site.name}, una app de BeneficioDiario`;
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function InviteOgImage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { referrer } = await loadInvite(code);
  return withShareImageCache(await renderInviteOg(referrer));
}

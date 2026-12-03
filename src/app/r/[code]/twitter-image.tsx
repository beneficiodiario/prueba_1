import { OG_SIZE } from "@/features/profile/components/og-cards";
import { site } from "@/lib/site";
import InviteOgImage from "./opengraph-image";

export const alt = `Invitación a ${site.name}, una app de BeneficioDiario`;
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default InviteOgImage;

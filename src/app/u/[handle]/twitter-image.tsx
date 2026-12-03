import { OG_SIZE } from "@/features/profile/components/og-cards";
import { site } from "@/lib/site";
import ProfileOgImage from "./opengraph-image";

export const alt = `Perfil público en ${site.name}`;
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default ProfileOgImage;

import { renderOgImage } from "@/components/marketing/og-image";
import { OG_SIZE, renderProfileOg, withShareImageCache } from "@/features/profile/components/og-cards";
import { loadPublicPhoto, loadPublicProfile } from "@/features/profile/public-data";
import { site } from "@/lib/site";

export const alt = `Perfil público en ${site.name}`;
export const size = OG_SIZE;
export const contentType = "image/png";
// Se genera en cada petición (un perfil que pasa a privado deja de enseñarse también al compartir),
// pero con 60 s de caché en la CDN para las repeticiones de los rastreadores.
export const dynamic = "force-dynamic";

export default async function ProfileOgImage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const profile = await loadPublicProfile(handle);
  // Perfil privado o inexistente: la imagen genérica de la marca (no revela nada).
  if (!profile) return withShareImageCache(await renderOgImage());
  return withShareImageCache(
    await renderProfileOg({
      displayName: profile.displayName,
      handle: profile.handle,
      frameId: profile.frameId,
      photo: await loadPublicPhoto(profile),
    }),
  );
}

import { renderFeatureImage } from "@/components/marketing/feature-og";
import { LANGS } from "@/lib/i18n";
import { FEATURE_PATHS, featureImage } from "@/lib/public-features";

/** Imagen para compartir de cada función, en los dos idiomas. Se generan todas al compilar: aquí no hay nada que calcular. */
const IMAGES = new Map(FEATURE_PATHS.flatMap((path) => LANGS.map((lang) => [featureImage(path, lang).split("/").at(-1) ?? "", { path, lang }] as const)));

export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = () => [...IMAGES.keys()].map((imagen) => ({ imagen }));

export async function GET(_request: Request, { params }: { params: Promise<{ imagen: string }> }) {
  const image = IMAGES.get((await params).imagen);
  if (!image) return new Response(null, { status: 404 });
  return new Response(await renderFeatureImage(image.path, image.lang), { headers: { "Content-Type": "image/jpeg" } });
}

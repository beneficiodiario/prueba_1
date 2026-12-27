import type { Metadata } from "next";
import { PERSON_PARAM, PublicSplitView, SplitLinkGone } from "@/features/splits/components/public-split";
import { openSplitLink } from "@/features/splits/share";
import { routes } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";

// Abrir el enlace no cambia nada (las vistas previas de WhatsApp también lo abren): solo avisa el botón.
// Límite por IP y por enlace en `src/proxy.ts`; `Referer` y buscadores, también en `next.config.ts`.
export const dynamic = "force-dynamic";

/** Lo mismo para cualquier enlace, valga o no: la vista previa del chat la ve quien mire la pantalla. */
export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const title = t("Te han enviado un gasto dividido", "Someone sent you a split bill");
  const description = t("Ábrelo para ver tu parte. No hace falta registrarse.", "Open it to see your share. No need to sign up.");
  const { openGraph, twitter } = socialMeta({ title, description, path: routes.sharedSplit, lang });
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    referrer: "no-referrer",
    // Sin `url`: con el código no se puede, y sin él la vista previa llevaría a una página que no existe.
    openGraph: { ...openGraph, url: undefined },
    twitter,
  };
}

export default async function SharedSplitPage({ params, searchParams }: PageProps<"/reparto/[token]">) {
  const i18n = await getI18n();
  const { token } = await params;
  const split = await openSplitLink(token, (await searchParams)[PERSON_PARAM]);
  return split ? <PublicSplitView split={split} token={token} i18n={i18n} /> : <SplitLinkGone t={i18n.t} />;
}

import type { Metadata } from "next";
import { getI18n } from "@/server/i18n";
import { PublicShell } from "@/components/marketing/public-shell";
import { NotFoundView } from "@/components/not-found-view";
import { site } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: t("Página no encontrada", "Page not found"),
    description: t(`Esta dirección no existe en ${site.name}.`, `This address doesn't exist on ${site.name}.`),
    robots: { index: false, follow: true },
  };
}

/** Rutas sin layout propio. Las que lo tienen (portada, zona privada) usan su `not-found`, sin repetir cabecera ni pie. */
export default function NotFound() {
  return (
    <PublicShell>
      <NotFoundView />
    </PublicShell>
  );
}

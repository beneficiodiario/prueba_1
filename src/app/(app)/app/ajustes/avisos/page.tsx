import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { countDevices } from "@/features/notifications/broadcast";
import { NewsForm } from "@/features/notifications/components/news-form";
import { isPushAdmin, pushEnabled } from "@/features/notifications/config";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

/** Vale también para la acción de enviar, que recorre todas las cuentas con avisos. */
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Enviar un aviso", "Send a notification") };
}

/** Avisos de los administradores. Para los demás, esta página no existe. */
export default async function NewsPage() {
  const [{ t }, user] = await Promise.all([getI18n(), requireUser()]);
  if (!pushEnabled() || !isPushAdmin(user)) notFound();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader
        back={{ href: routes.settings, label: t("Ajustes", "Settings") }}
        title={t("Enviar un aviso", "Send a notification")}
        subtitle={t("Llega a todas las personas con los avisos activados, cada una en su idioma.", "It reaches everyone with notifications turned on, each in their own language.")}
      />
      <NewsForm counts={await countDevices()} />
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { countDevices } from "@/features/notifications/broadcast";
import { AdminTestForm } from "@/features/notifications/components/admin-test-form";
import { NewsForm } from "@/features/notifications/components/news-form";
import { isPushAdmin, pushEnabled } from "@/features/notifications/config";
import { tables } from "@/lib/db";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

/** Vale también para la acción de enviar, que recorre todas las cuentas con avisos. */
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Panel de administrador", "Admin panel") };
}

/** Pruebas y avisos de los administradores. Para los demás, esta página no existe. */
export default async function AdminPage() {
  const [{ t }, user] = await Promise.all([getI18n(), requireUser()]);
  if (!pushEnabled() || !isPushAdmin(user)) notFound();
  const [devices, counts] = await Promise.all([tables.pushDevices.all(user.id), countDevices()]);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader
        back={{ href: routes.settings, label: t("Ajustes", "Settings") }}
        title={t("Panel de administrador", "Admin panel")}
        subtitle={t("Solo lo ven los administradores.", "Only administrators see this.")}
      />
      <div className="flex flex-col gap-10">
        <section aria-labelledby="admin-prueba" className="flex flex-col gap-3">
          <div className="px-1">
            <h2 id="admin-prueba" className="text-lg font-semibold text-fg">
              {t("Probar un aviso", "Test a notification")}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">{t("Llega solo a tus dispositivos.", "It only reaches your own devices.")}</p>
          </div>
          <AdminTestForm devices={devices.sort((a, b) => b.createdAt - a.createdAt).map(({ id, label, createdAt }) => ({ id, label, createdAt }))} />
        </section>
        <section aria-labelledby="admin-todos" className="flex flex-col gap-3">
          <div className="px-1">
            <h2 id="admin-todos" className="text-lg font-semibold text-fg">
              {t("Enviar un aviso a todos", "Send a notification to everyone")}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              {t("Llega a todas las personas con los avisos activados, cada una en su idioma.", "It reaches everyone with notifications turned on, each in their own language.")}
            </p>
          </div>
          <NewsForm counts={counts} />
        </section>
      </div>
    </div>
  );
}

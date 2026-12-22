import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PublicShell } from "@/components/marketing/public-shell";
import { PageHeader } from "@/components/ui";
import { SharedAccountView, SharedDisclaimer } from "@/features/profile/components/shared-data";
import { loadPublicProfile } from "@/features/profile/public-data";
import { getSharedNumbers } from "@/features/profile/server/shared-view";
import { profilePath } from "@/features/profile/ui-logic";
import { getI18n } from "@/server/i18n";
import { getCurrentUser } from "@/server/session";

export const dynamic = "force-dynamic";

/** Sin el nombre de la cuenta: el título lo guarda el historial del navegador. */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Cuenta compartida", "Shared account"), robots: { index: false, follow: false }, alternates: { canonical: null } };
}

/** Una cuenta de un perfil público, en solo lectura. Sin sesión se vuelve al perfil, que solo enseña nombres. */
export default async function PublicAccountPage({ params }: PageProps<"/u/[handle]/cuenta/[id]">) {
  const { t } = await getI18n();
  const { handle, id } = await params;
  const profile = await loadPublicProfile(handle);
  if (!profile) notFound();
  const back = profilePath(profile.handle);
  const user = await getCurrentUser();
  if (!user) redirect(back);
  const numbers = await getSharedNumbers(user.id, profile.handle);
  const account = numbers?.accounts.find((a) => a.id === id);
  if (!account) notFound();

  return (
    <PublicShell>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-4 pb-16 pt-6 sm:pt-10">
        <PageHeader
          back={{ href: back, label: profile.displayName }}
          title={account.name}
          subtitle={t("Solo lectura.", "Read-only.")}
          className="pb-0"
        />
        <SharedAccountView account={account} />
        <SharedDisclaimer name={profile.displayName} />
      </div>
    </PublicShell>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { ProfileView } from "@/features/profile/components/profile-view";
import { getProfileOverview } from "@/features/profile/server/service";
import { routes, site } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Mi perfil", "My profile") };
}

export default async function ProfilePage() {
  const { t } = await getI18n();
  const user = await requireUser();
  const overview = await getProfileOverview(user.id, { name: user.name, email: user.email });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader
        title={t("Mi perfil", "My profile")}
        subtitle={t("Tu foto, tu marco, tus hitos y tus invitaciones.", "Your photo, frame, milestones and invites.")}
        back={{ href: routes.settings, label: t("Ajustes", "Settings") }}
      />
      <ProfileView overview={overview} origin={site.url} />
    </div>
  );
}

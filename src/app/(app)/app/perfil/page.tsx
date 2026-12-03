import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { ProfileView } from "@/features/profile/components/profile-view";
import { getProfileOverview } from "@/features/profile/server/service";
import { routes, site } from "@/lib/site";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Mi perfil" };

export default async function ProfilePage() {
  const user = await requireUser();
  const overview = await getProfileOverview(user.id, { name: user.name, email: user.email });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader
        title="Mi perfil"
        subtitle="Tu foto, tu marco, tus hitos y tus invitaciones."
        back={{ href: routes.settings, label: "Ajustes" }}
      />
      <ProfileView overview={overview} origin={site.url} />
    </div>
  );
}

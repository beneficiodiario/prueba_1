import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { getPlanAccess, plansOnSale } from "@/features/plans/access";
import { PlanSection } from "@/features/plans/components/plan-section";
import { BlockedSection } from "@/features/profile/components/blocked-section";
import { ProfileView } from "@/features/profile/components/profile-view";
import { listBlocks } from "@/features/profile/server/blocks";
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
  const [overview, access, blocks] = await Promise.all([
    getProfileOverview(user.id, { name: user.name, email: user.email }),
    getPlanAccess(user),
    listBlocks(user.id),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col">
      <PageHeader
        title={t("Mi perfil", "My profile")}
        subtitle={t("Tu foto, tu plan, tu marco, tus hitos y tus invitaciones.", "Your photo, plan, frame, milestones and invites.")}
        back={{ href: routes.settings, label: t("Ajustes", "Settings") }}
      />
      <ProfileView
        overview={overview}
        accountImage={user.image}
        origin={site.url}
        plan={<PlanSection plan={access.plan} until={access.until} onSale={plansOnSale()} from="perfil" />}
      />
      <BlockedSection blocks={blocks} />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PublicShell } from "@/components/marketing/public-shell";
import { buttonClasses } from "@/components/ui";
import { InviteCard, InviteGone } from "@/features/accounts/components/invite-card";
import { previewInvite } from "@/features/accounts/sharing";
import { routes, site } from "@/lib/site";
import { socialMeta } from "@/lib/social-meta";
import { getI18n } from "@/server/i18n";
import { getCurrentUser } from "@/server/session";

// Abrir el enlace nunca lo gasta (las vistas previas de WhatsApp también lo abren): solo aceptar,
// ya con sesión, en `/app/unirse/<código>`. Límite por IP en `src/proxy.ts`.
export const dynamic = "force-dynamic";

/** Sin nombres: la vista previa del chat la puede ver cualquiera que mire la pantalla. */
export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const title = t(`Te invitan a una cuenta compartida en ${site.name}`, `You're invited to a shared account in ${site.name}`);
  const description = t("Ábrelo para ver quién te invita y unirte.", "Open it to see who invited you and join.");
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    referrer: "no-referrer",
    ...socialMeta({ title, description, path: routes.accountInvite, lang }),
  };
}

export default async function PublicInvitePage({ params }: PageProps<"/unirse/[token]">) {
  const i18n = await getI18n();
  const { t } = i18n;
  const { token } = await params;
  const accept = `${routes.acceptAccountInvite}/${encodeURIComponent(token)}`;
  if (await getCurrentUser()) redirect(accept);
  const preview = await previewInvite(token, null);
  const next = `?next=${encodeURIComponent(accept)}`;

  return (
    <PublicShell>
      {preview ? (
        <InviteCard preview={preview} i18n={i18n}>
          <Link href={`${routes.register}${next}`} className={buttonClasses({ size: "lg", fullWidth: true })}>
            {t("Crear mi cuenta gratis y unirme", "Create my free account and join")}
          </Link>
          <Link href={`${routes.login}${next}`} className={buttonClasses({ size: "lg", variant: "ghost", fullWidth: true })}>
            {t("Ya tengo cuenta", "I already have an account")}
          </Link>
        </InviteCard>
      ) : (
        <InviteGone
          t={t}
          action={
            <Link href={routes.home} className={buttonClasses({ variant: "secondary" })}>
              {t(`Conocer ${site.name}`, `Discover ${site.name}`)}
            </Link>
          }
        />
      )}
    </PublicShell>
  );
}

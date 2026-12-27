import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui";
import { AcceptInviteForm } from "@/features/accounts/components/accept-invite-form";
import { InviteCard, InviteGone } from "@/features/accounts/components/invite-card";
import { previewInvite } from "@/features/accounts/sharing";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";
import { requireUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("Unirse a una cuenta", "Join an account") };
}

export default async function AcceptInvitePage({ params }: PageProps<"/app/unirse/[token]">) {
  const user = await requireUser();
  const i18n = await getI18n();
  const { t } = i18n;
  const { token } = await params;
  const preview = await previewInvite(token, user.id);
  const toAccounts = (
    <Link href={routes.accounts} className={buttonClasses({ variant: "secondary" })}>
      {t("Ir a mis cuentas", "Go to my accounts")}
    </Link>
  );
  if (!preview) return <InviteGone t={t} action={toAccounts} />;

  return (
    <InviteCard preview={preview} i18n={i18n}>
      {preview.isOwner ? (
        <>
          <p className="mb-2 rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
            {t("Este enlace es tuyo: envíaselo a la persona con la que quieras compartir la cuenta.", "This link is yours: send it to the person you want to share the account with.")}
          </p>
          {toAccounts}
        </>
      ) : preview.joinedId ? (
        <Link href={`${routes.sharedAccounts}/${encodeURIComponent(preview.joinedId)}`} className={buttonClasses({ size: "lg", fullWidth: true })}>
          {t("Ya estás dentro: abrir la cuenta", "You're already in: open the account")}
        </Link>
      ) : (
        <AcceptInviteForm token={token} accountName={preview.account.name} defaultName={user.name.trim().slice(0, 40)} />
      )}
    </InviteCard>
  );
}

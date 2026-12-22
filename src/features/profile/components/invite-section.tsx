"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, CardDescription, CardTitle, Field, Input, toast } from "@/components/ui";
import { site } from "@/lib/site";
import { claimInviteAction } from "../actions";
import { FRAME_UNLOCKS_OPEN } from "../catalog";
import type { MyProfile } from "../types";
import { invitedLabel, inviteUrl, pendingLabel } from "../ui-logic";
import { ShareLink } from "./share-links";

export interface InviteSectionProps {
  profile: MyProfile;
  origin: string;
  referrals: number;
  pending: number;
  canClaim: boolean;
}

/** Invitar: cuántas personas van, el enlace con su nombre y, en una cuenta nueva, quién le invitó. */
export function InviteSection({ profile, origin, referrals, pending, canClaim }: InviteSectionProps) {
  const { t, lang } = useI18n();
  return (
    <section aria-labelledby="perfil-invitar" className="flex flex-col gap-3">
      <h2 id="perfil-invitar" className="px-1 font-display text-lg font-bold tracking-tight text-fg">
        {FRAME_UNLOCKS_OPEN ? t("Invita y consigue marcos", "Invite people and earn frames") : t("Invita y suma hitos", "Invite people and reach milestones")}
      </h2>
      <Card padding="md" className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-[16px] bg-brand-500/12 text-brand-fg">
            <Users aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-base">
              {referrals === 1 ? t("1 persona invitada", "1 person invited") : t(`${referrals} personas invitadas`, `${referrals} people invited`)}
            </CardTitle>
            <CardDescription>{invitedLabel(referrals, lang)}</CardDescription>
            {pending > 0 && <CardDescription>{pendingLabel(pending, lang)}</CardDescription>}
          </div>
        </div>
        <p className="text-sm leading-relaxed text-fg-muted">
          {t(
            "Cuando alguien crea su cuenta con tu enlace y apunta su primer movimiento, cuenta para tus hitos «Embajador», «Líder» y «Leyenda». Solo verás cuántas personas, nunca quiénes.",
            "When someone creates an account with your link and adds their first transaction, it counts towards your “Ambassador”, “Leader” and “Legend” milestones. You’ll only see how many people, never who.",
          )}
        </p>
        <ShareLink
          label={t("Tu enlace de invitación", "Your invite link")}
          url={inviteUrl(origin, profile.handle ?? profile.referralCode)}
          what={t("invitación", "invite")}
          shareTitle={t(`Te invito a ${site.name}`, `Join me on ${site.name}`)}
          shareText={t(
            `Te invito a ${site.name}: gastos, tickets e inversiones en un solo sitio. Es gratis.`,
            `Join me on ${site.name}: expenses, receipts and investments all in one place. It’s free.`,
          )}
        />
        <p className="text-sm text-fg-muted">
          {profile.inviteName
            ? t(`Quien lo abra verá «${profile.inviteName} te invita a ${site.name}».`, `Whoever opens it will see “${profile.inviteName} invites you to ${site.name}”.`)
            : t("Para que salga tu nombre al abrirlo, guarda arriba un nombre o una dirección pública.", "To have your name show when it’s opened, save a public name or address above.")}
        </p>
      </Card>
      {canClaim && <ClaimInvite />}
    </section>
  );
}

function ClaimInvite() {
  const { t } = useI18n();
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!invite.trim()) {
      setError(t("Pega su enlace o escribe su @dirección.", "Paste their link or enter their @address."));
      return;
    }
    setSending(true);
    const result = await claimInviteAction(invite).catch(() => null);
    setSending(false);
    if (!result?.ok) {
      setError(result?.error ?? t("No hemos podido conectar. Inténtalo de nuevo.", "We couldn’t connect. Try again."));
      return;
    }
    toast.success(t("Guardado", "Saved"), {
      description: t("Le contará en cuanto tengas un movimiento apuntado.", "It will count for them once you have a transaction logged."),
    });
    router.refresh();
  }

  return (
    <Card padding="md">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Field
          label={t("¿Te ha invitado alguien?", "Did someone invite you?")}
          id="perfil-quien-invita"
          error={error}
          hint={t("Si llegaste sin su enlace, pégalo aquí o escribe su @dirección. Solo durante tu primera semana.", "If you got here without their link, paste it or enter their @address. Only during your first week.")}
        >
          <Input
            name="invite"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="@ana"
            maxLength={300}
            value={invite}
            onChange={(e) => {
              setInvite(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <Button type="submit" variant="secondary" loading={sending} className="self-start">
          {t("Guardar", "Save")}
        </Button>
      </form>
    </Card>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "@/components/host/navigation";
import { Flag, Link2, SlidersHorizontal, UserMinus } from "lucide-react";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Avatar, Button, ConfirmDialog, IconButton, ListGroup, ListRow, Sheet, toast } from "@/components/ui";
import { ReportSheet } from "@/features/profile/components/profile-safety";
import { ShareLink } from "@/features/profile/components/share-links";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import type { ActionResult } from "@/lib/result";
import { site } from "@/lib/site";
import { permissionText } from "../permissions";
import { FULL_SHARE, formatShare, takenBps } from "../shares";
import type { AccountSharing, Terms } from "../sharing";
import { createInviteAction, removeMemberAction, revokeInviteAction } from "../sharing-actions";
import { MemberSheet } from "./member-sheet";
import { NEW_TERMS, TermsFields, termsOfDraft } from "./terms-fields";

export interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  account: { id: string; name: string };
  sharing: AccountSharing;
  canInvite: boolean;
}

/** Hoja del titular: crear el enlace de invitación, y decidir quién sigue dentro y con qué condiciones. */
export function ShareSheet({ open, onClose, account, sharing, canInvite }: ShareSheetProps) {
  const createInvite = useAction(createInviteAction);
  const revokeInvite = useAction(revokeInviteAction);
  const removeMember = useAction(removeMemberAction);
  const { t, locale, lang } = useI18n();
  const router = useRouter();
  const [invite, setInvite] = useState<{ url: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState<"create" | "revoke" | "remove" | null>(null);
  const [removing, setRemoving] = useState<AccountSharing["members"][number] | null>(null);
  const [reporting, setReporting] = useState(false);
  const [terms, setTerms] = useState(NEW_TERMS);
  const [shareError, setShareError] = useState<string>();
  const [editing, setEditing] = useState<{ member: AccountSharing["members"][number] | null; open: boolean; key: number }>({ member: null, open: false, key: 0 });
  const expiresAt = invite?.expiresAt ?? sharing.invite?.expiresAt;
  const taken = takenBps(sharing.members);
  const describe = ({ permission, shareBps }: Terms) =>
    [permissionText(permission).label[lang], shareBps ? formatShare(shareBps, locale) : null].filter(Boolean).join(" · ");
  const day = (ms: number) => formatDate(dateInTimeZone(new Date(ms)), "medium", locale);

  async function run<T>(kind: NonNullable<typeof busy>, action: Promise<ActionResult<T>>, onDone: (data: T) => void) {
    setBusy(kind);
    const result = await action;
    setBusy(null);
    if (!result.ok) {
      setShareError(result.fieldErrors?.shareBps);
      if (!result.fieldErrors?.shareBps) toast.error(result.error);
      return;
    }
    onDone(result.data);
    router.refresh();
  }

  const create = () => run("create", createInvite(account.id, termsOfDraft(terms)), setInvite);

  const revoke = () =>
    run("revoke", revokeInvite(account.id), () => {
      setInvite(null);
      toast.success(t("Enlace anulado", "Link cancelled"));
    });

  const remove = (member: AccountSharing["members"][number]) =>
    run("remove", removeMember(member.id), () => {
      setRemoving(null);
      toast.success(t(`${member.name} ya no ve esta cuenta`, `${member.name} can no longer see this account`));
    });

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={t(`Compartir «${account.name}»`, `Share “${account.name}”`)}
        description={t(
          "Quien se una verá el saldo y todo el extracto, también lo anterior. No verá tus otras cuentas.",
          "Anyone who joins will see the balance and the full statement, including past entries. They won't see your other accounts.",
        )}
      >
        <div className="flex flex-col gap-6">
          {sharing.members.length > 0 && (
            <ListGroup label={t("Con acceso", "With access")}>
              {taken > 0 && (
                <ListRow
                  leading={<Avatar name={t("Tú", "You")} size="md" decorative />}
                  title={t("Tú", "You")}
                  subtitle={`${t("Titular", "Owner")} · ${formatShare(FULL_SHARE - taken, locale)}`}
                />
              )}
              {sharing.members.map((member) => (
                <ListRow
                  key={member.id}
                  leading={<Avatar name={member.name} size="md" decorative />}
                  title={member.name}
                  subtitle={
                    <>
                      <span className="block text-fg">{describe(member)}</span>
                      {t(`Desde el ${day(member.createdAt)}`, `Since ${day(member.createdAt)}`)}
                    </>
                  }
                  trailing={
                    <span className="flex">
                      <IconButton
                        variant="ghost"
                        aria-label={t(`Cambiar permiso y parte de ${member.name}`, `Change permission and share for ${member.name}`)}
                        onClick={() => setEditing((s) => ({ member, open: true, key: s.key + 1 }))}
                      >
                        <SlidersHorizontal />
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        aria-label={t(`Quitar a ${member.name}`, `Remove ${member.name}`)}
                        onClick={() => setRemoving(member)}
                      >
                        <UserMinus />
                      </IconButton>
                    </span>
                  }
                />
              ))}
            </ListGroup>
          )}

          {invite ? (
            <div className="flex flex-col gap-3">
              <ShareLink
                label={t("Enlace de invitación", "Invite link")}
                url={invite.url}
                what={t("invitación", "invite")}
                shareTitle={site.name}
                shareText={t(`Te invito a llevar conmigo una cuenta en ${site.name}:`, `Join me on a shared account in ${site.name}:`)}
              />
              <p className="text-sm text-fg-muted">
                {t("Ofrece", "Offers")}: {describe(termsOfDraft(terms))}.{" "}
                {t(
                  `Vale para una persona y caduca el ${day(invite.expiresAt)}. Envíaselo solo a ella: cópialo ahora, porque no lo volveremos a enseñar.`,
                  `It works for one person and expires on ${day(invite.expiresAt)}. Send it only to them, and copy it now: we won't show it again.`,
                )}
              </p>
            </div>
          ) : (
            expiresAt && (
              <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
                {sharing.invite && `${describe(sharing.invite)}. `}
                {t(
                  `Hay un enlace sin usar que caduca el ${day(expiresAt)}. Si lo has perdido, crea otro: el anterior dejará de valer.`,
                  `There's an unused link that expires on ${day(expiresAt)}. If you've lost it, create another: the old one will stop working.`,
                )}
              </p>
            )
          )}

          {!invite && canInvite && (
            <div className="flex flex-col gap-3">
              {sharing.members.length > 0 && <h3 className="font-semibold text-fg">{t("Invitar a otra persona", "Invite someone else")}</h3>}
              <TermsFields
                value={terms}
                onChange={(next) => {
                  setTerms(next);
                  setShareError(undefined);
                }}
                freeBps={FULL_SHARE - taken}
                shareError={shareError}
              />
            </div>
          )}

          <div className="flex flex-col gap-2">
            {!invite && canInvite && (
              <Button size="lg" fullWidth leftIcon={<Link2 />} loading={busy === "create"} onClick={create}>
                {expiresAt ? t("Crear otro enlace", "Create another link") : t("Crear enlace de invitación", "Create invite link")}
              </Button>
            )}
            {!canInvite && (
              <p className="text-center text-sm text-fg-muted">
                {t("Has llegado al máximo de personas. Quita a alguien para invitar a otra.", "You've reached the maximum number of people. Remove someone to invite another.")}
              </p>
            )}
            {expiresAt && (
              <Button variant="ghost-danger" size="sm" loading={busy === "revoke"} onClick={revoke} className="self-center">
                {t("Anular enlace", "Cancel link")}
              </Button>
            )}
            {sharing.members.length > 0 && (
              <Button variant="ghost" size="sm" leftIcon={<Flag />} onClick={() => setReporting(true)} className="self-center">
                {t("Denunciar a alguien", "Report someone")}
              </Button>
            )}
          </div>
        </div>
      </Sheet>
      {editing.member && (
        <MemberSheet
          key={editing.key}
          open={editing.open}
          onClose={() => setEditing((s) => ({ ...s, open: false }))}
          member={editing.member}
          freeBps={FULL_SHARE - taken + (editing.member.shareBps ?? 0) - (sharing.invite?.shareBps ?? 0)}
        />
      )}
      <ReportSheet open={reporting} onClose={() => setReporting(false)} target={{ kind: "account", id: account.id }} signedIn />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && void remove(removing)}
        loading={busy === "remove"}
        title={t(`¿Quitar a ${removing?.name ?? ""}?`, `Remove ${removing?.name ?? ""}?`)}
        description={
          removing?.shareBps
            ? t(
                "Dejará de ver la cuenta al momento y su parte vuelve a ser tuya. Los movimientos que apuntó se quedan, y lo que esté sin pagar sigue en el balance, sin su nombre.",
                "They'll lose access right away and their share goes back to you. The transactions they added will stay, and anything unpaid stays in the balance, without their name.",
              )
            : t("Dejará de ver la cuenta al momento. Los movimientos que apuntó se quedan.", "They'll lose access right away. The transactions they added will stay.")
        }
        confirmLabel={t("Quitar", "Remove")}
        tone="danger"
      />
    </>
  );
}

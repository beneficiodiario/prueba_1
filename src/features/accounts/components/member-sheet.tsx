"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "@/components/host/navigation";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { Button, Sheet, toast } from "@/components/ui";
import type { AccountSharing } from "../sharing";
import { updateMemberAction } from "../sharing-actions";
import { TermsFields, draftOf, termsOfDraft } from "./terms-fields";

export interface MemberSheetProps {
  open: boolean;
  onClose: () => void;
  member: AccountSharing["members"][number];
  /** Porcentaje que puede tener como mucho: lo que no tienen los demás. */
  freeBps: number;
}

/** El titular cambia lo que puede hacer una persona y su parte. Vale al momento. */
export function MemberSheet({ open, onClose, member, freeBps }: MemberSheetProps) {
  const updateMember = useAction(updateMemberAction);
  const { t, locale } = useI18n();
  const router = useRouter();
  const [draft, setDraft] = useState(() => draftOf(member, locale));
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await updateMember(member.id, termsOfDraft(draft));
    setSaving(false);
    if (!result.ok) {
      setError(result.fieldErrors?.shareBps);
      if (!result.fieldErrors?.shareBps) toast.error(result.error);
      return;
    }
    toast.success(t("Cambios guardados", "Changes saved"));
    onClose();
    router.refresh();
  }

  return (
    <Sheet open={open} onClose={onClose} title={member.name} description={t("El cambio vale desde ahora mismo.", "The change takes effect right away.")}>
      <form noValidate onSubmit={save} className="flex flex-col gap-6">
        <TermsFields
          value={draft}
          onChange={(next) => {
            setDraft(next);
            setError(undefined);
          }}
          freeBps={freeBps}
          shareError={error}
        />
        <Button type="submit" size="lg" fullWidth loading={saving}>
          {t("Guardar", "Save")}
        </Button>
      </form>
    </Sheet>
  );
}

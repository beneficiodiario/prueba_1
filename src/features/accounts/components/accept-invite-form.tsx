"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, Input, toast } from "@/components/ui";
import { routes } from "@/lib/site";
import { acceptInviteAction } from "../sharing-actions";

/** Aceptar la invitación. El nombre es el que verán los demás junto a cada movimiento. */
export function AcceptInviteForm({ token, accountName, defaultName }: { token: string; accountName: string; defaultName: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string>();
  const [joining, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await acceptInviteAction(token, name);
      if (!result.ok) {
        setError(result.fieldErrors?.name);
        if (!result.fieldErrors?.name) toast.error(result.error);
        return;
      }
      toast.success(t(`Ya estás en «${accountName}»`, `You've joined “${accountName}”`));
      router.replace(`${routes.sharedAccounts}/${encodeURIComponent(result.data.id)}`);
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex w-full flex-col gap-5 text-left">
      <Field
        label={t("Tu nombre en la cuenta", "Your name on the account")}
        hint={t("Lo verán los demás junto a lo que apuntes.", "Others will see it next to what you add.")}
        error={error}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={joining}>
        {t("Unirme a la cuenta", "Join the account")}
      </Button>
    </form>
  );
}

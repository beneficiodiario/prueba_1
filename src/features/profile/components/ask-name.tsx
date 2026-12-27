"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, Field, Input } from "@/components/ui";
import { authErrorMessage, callAuth } from "@/features/auth/errors";
import { validateName } from "@/features/auth/validation";
import { authClient } from "@/lib/auth-client";

const ID = "inicio-nombre";

/** Para las cuentas sin nombre: se crean al entrar con un código sin haber pasado por el registro. */
export function AskName() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const invalid = validateName(name, lang);
    setError(invalid);
    if (invalid) {
      document.getElementById(ID)?.focus();
      return;
    }
    setSaving(true);
    const { error: authError } = await callAuth(() => authClient.updateUser({ name: name.trim() }));
    setSaving(false);
    if (authError) {
      setError(authErrorMessage(authError, "updateUser", lang).message);
      return;
    }
    router.refresh();
  }

  return (
    <Card as="section" padding="md">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field id={ID} label={t("¿Cómo te llamas?", "What’s your name?")} error={error} className="min-w-0 flex-1">
          <Input
            name="name"
            autoComplete="name"
            autoCapitalize="words"
            placeholder={t("Cómo quieres que te llamemos", "What we should call you")}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </Field>
        <Button type="submit" loading={saving}>
          {t("Guardar", "Save")}
        </Button>
      </form>
    </Card>
  );
}

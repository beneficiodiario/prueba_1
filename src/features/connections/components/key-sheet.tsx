"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { ExternalLink, LockKeyhole, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, Input, Sheet, buttonClasses } from "@/components/ui";
import type { ConnectionProvider } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { changeKeyAction, connectAction } from "../actions";
import { providerInfo } from "../providers";

/** De quién se pide la clave. Con `id`, se cambia la de una conexión que ya existe. */
export interface KeyTarget {
  provider: ConnectionProvider;
  id: string | null;
}

/** Cómo crear una clave de solo lectura y dónde pegarla. Lo que se escribe no se guarda en el estado de React. */
export function KeySheet({ open, target, onClose, onSaved }: { open: boolean; target: KeyTarget; onClose: () => void; onSaved: (id: string) => void }) {
  const { t } = useI18n();
  const { name } = providerInfo(target.provider, t);
  const [pending, startTransition] = useTransition();
  return (
    <Sheet
      open={open}
      onClose={() => !pending && onClose()}
      size="lg"
      title={target.id ? t(`Cambiar la clave de ${name}`, `Change your ${name} key`) : t(`Conectar ${name}`, `Connect ${name}`)}
      description={t("Necesitas una clave que solo permita leer.", "You need a key that can only read.")}
      footer={
        <Button type="submit" form="connection-key" fullWidth loading={pending} leftIcon={<ShieldCheck />}>
          {target.id ? t("Cambiar la clave", "Change key") : t("Conectar", "Connect")}
        </Button>
      }
    >
      <KeyForm target={target} onSaved={onSaved} startTransition={startTransition} />
    </Sheet>
  );
}

function KeyForm({ target, onSaved, startTransition }: { target: KeyTarget; onSaved: (id: string) => void; startTransition: (run: () => Promise<void>) => void }) {
  const { t } = useI18n();
  const { name, url, fields, steps, safety } = providerInfo(target.provider, t);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const secrets = Object.fromEntries(fields.map((f) => [f.name, String(data.get(f.name) ?? "").trim()]));
    const wrong = Object.fromEntries(
      fields
        .filter((f) => !f.pattern.test(secrets[f.name]))
        .map((f) => [f.name, secrets[f.name] ? t("No tiene el formato esperado. Cópialo otra vez.", "That isn’t the expected format. Copy it again.") : t("Falta este dato.", "This is missing.")]),
    );
    setErrors(wrong);
    setProblem(null);
    const [first] = Object.keys(wrong);
    if (first) {
      form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    startTransition(async () => {
      const result = await (target.id ? changeKeyAction(target.id, secrets) : connectAction(target.provider, secrets)).catch(() => null);
      if (result?.ok) return onSaved(result.data.id);
      setErrors(result?.fieldErrors ?? {});
      setProblem(result?.error ?? t("No hemos podido comprobar la clave. Comprueba tu conexión y vuelve a intentarlo.", "We couldn’t check the key. Check your connection and try again."));
    });
  };

  return (
    <form id="connection-key" onSubmit={submit} noValidate autoComplete="off" className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-card bg-surface-sunken p-4">
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-fg marker:font-semibold marker:text-fg-muted">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="flex items-start gap-2.5 text-sm leading-snug text-fg-muted">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-fg" />
          {safety}
        </p>
        <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "sm" })}>
          <ExternalLink aria-hidden />
          {t(`Abrir ${name}`, `Open ${name}`)}
        </a>
      </div>
      {fields.map((f) => (
        <Field key={f.name} label={f.label} error={errors[f.name]}>
          <Input
            name={f.name}
            type={f.visible ? "text" : "password"}
            inputMode={f.visible ? "numeric" : undefined}
            // Ni el gestor de contraseñas ni el corrector tienen nada que hacer aquí.
            autoComplete={f.visible ? "off" : "new-password"}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={600}
          />
        </Field>
      ))}
      {problem && (
        <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger-fg">
          {problem}
        </p>
      )}
      <p className="flex items-start gap-2.5 text-[13px] leading-snug text-fg-muted">
        <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
        <span>
          {t(
            `La guardamos cifrada, solo la usamos para leer ${name} y no la volvemos a enseñar. Se borra al desconectar. `,
            `We store it encrypted, only use it to read ${name} and never show it again. It’s deleted when you disconnect. `,
          )}
          <Link href={routes.legal.privacy} className="font-medium text-brand-fg underline underline-offset-4">
            {t("Más en la política de privacidad", "More in the privacy policy")}
          </Link>
        </span>
      </p>
    </form>
  );
}

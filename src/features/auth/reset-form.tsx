"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CircleCheck, Unlink } from "lucide-react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, IconTile, buttonClasses } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { routes } from "@/lib/site";
import { authErrorMessage, callAuth } from "./errors";
import { FormAlert, focusFirstInvalid } from "./form-alert";
import { PasswordInput } from "./password-input";
import { StrengthMeter } from "./strength-meter";
import { validateNewPassword } from "./validation";

type Fields = "password" | "confirm";
const ORDER: readonly Fields[] = ["password", "confirm"];
const ID = "restablecer";

export interface ResetFormProps {
  token: string | null;
  /** Mensaje si better-auth redirigió con `?error=INVALID_TOKEN`. */
  linkError: string | null;
}

export function ResetForm({ token, linkError }: ResetFormProps) {
  const reduced = useReducedMotion();
  const { t, lang } = useI18n();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(
    linkError ?? (token ? null : t("Este enlace está incompleto. Ábrelo de nuevo desde el correo o pide uno nuevo.", "This link is incomplete. Open it again from the email or request a new one.")),
  );
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !token) return;
    const found: Partial<Record<Fields, string>> = {
      password: validateNewPassword(password, lang),
      confirm: !confirm ? t("Repite la contraseña.", "Repeat the password.") : confirm !== password ? t("Las contraseñas no coinciden.", "The passwords don't match.") : undefined,
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      focusFirstInvalid(ORDER, found, ID);
      return;
    }
    setSubmitting(true);
    const { error } = await callAuth(() => authClient.resetPassword({ newPassword: password, token }));
    setSubmitting(false);
    if (error) {
      const info = authErrorMessage(error, "reset", lang);
      if (info.field === "token") setTokenError(info.message);
      else if (info.field === "newPassword") {
        setErrors({ password: info.message });
        focusFirstInvalid(ORDER, { password: info.message }, ID);
      } else setFormError(info.message);
      return;
    }
    setDone(true);
  }

  const enter = {
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const },
  };

  if (done) {
    return (
      <motion.div {...enter} className="flex flex-col gap-5" role="status" aria-live="polite">
        <IconTile icon={CircleCheck} size="lg" color="var(--success)" />
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl font-bold tracking-tight text-fg">{t("Contraseña cambiada", "Password changed")}</h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">
            {t("Ya puedes entrar con tu nueva contraseña. Por seguridad hemos cerrado la sesión en tus otros dispositivos.", "You can now sign in with your new password. For security, we've signed you out on your other devices.")}
          </p>
        </div>
        <Link href={routes.login} className={buttonClasses({ size: "lg", fullWidth: true })}>
          {t("Entrar", "Sign in")}
        </Link>
      </motion.div>
    );
  }

  if (tokenError) {
    return (
      <motion.div {...enter} className="flex flex-col gap-5" role="alert">
        <IconTile icon={Unlink} size="lg" color="var(--warning)" />
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl font-bold tracking-tight text-fg">{t("El enlace no sirve", "This link doesn't work")}</h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">{tokenError}</p>
        </div>
        <Link href={routes.forgot} className={buttonClasses({ size: "lg", fullWidth: true })}>
          {t("Pedir un enlace nuevo", "Request a new link")}
        </Link>
        <Link href={routes.login} className="text-center text-sm font-medium text-brand-fg hover:underline">
          {t("Volver a entrar", "Back to sign in")}
        </Link>
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormAlert>{formError}</FormAlert>
      <div className="flex flex-col gap-2.5">
        <Field label={t("Nueva contraseña", "New password")} error={errors.password} id={`${ID}-password`}>
          <PasswordInput
            name="new-password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            aria-describedby={`${ID}-strength`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <StrengthMeter id={`${ID}-strength`} password={password} />
      </div>
      <Field label={t("Repite la contraseña", "Repeat the password")} error={errors.confirm} id={`${ID}-confirm`}>
        <PasswordInput
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
        />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={submitting}>
        {t("Guardar contraseña", "Save password")}
      </Button>
    </form>
  );
}

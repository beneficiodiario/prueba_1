"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CircleCheck, Unlink } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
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
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(
    linkError ?? (token ? null : "Este enlace está incompleto. Ábrelo de nuevo desde el correo o pide uno nuevo."),
  );
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !token) return;
    const found: Partial<Record<Fields, string>> = {
      password: validateNewPassword(password),
      confirm: !confirm ? "Repite la contraseña." : confirm !== password ? "Las contraseñas no coinciden." : undefined,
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
      const info = authErrorMessage(error, "reset");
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
          <h2 className="font-display text-xl font-bold tracking-tight text-fg">Contraseña cambiada</h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">
            Ya puedes entrar con tu nueva contraseña. Por seguridad hemos cerrado la sesión en tus otros dispositivos.
          </p>
        </div>
        <Link href={routes.login} className={buttonClasses({ size: "lg", fullWidth: true })}>
          Entrar
        </Link>
      </motion.div>
    );
  }

  if (tokenError) {
    return (
      <motion.div {...enter} className="flex flex-col gap-5" role="alert">
        <IconTile icon={Unlink} size="lg" color="var(--warning)" />
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl font-bold tracking-tight text-fg">El enlace no sirve</h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">{tokenError}</p>
        </div>
        <Link href={routes.forgot} className={buttonClasses({ size: "lg", fullWidth: true })}>
          Pedir un enlace nuevo
        </Link>
        <Link href={routes.login} className="text-center text-sm font-medium text-brand-fg hover:underline">
          Volver a entrar
        </Link>
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormAlert>{formError}</FormAlert>
      <div className="flex flex-col gap-2.5">
        <Field label="Nueva contraseña" error={errors.password} id={`${ID}-password`}>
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
      <Field label="Repite la contraseña" error={errors.confirm} id={`${ID}-confirm`}>
        <PasswordInput
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
        />
      </Field>
      <Button type="submit" size="lg" fullWidth loading={submitting}>
        Guardar contraseña
      </Button>
    </form>
  );
}

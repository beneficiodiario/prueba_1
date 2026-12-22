"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { MailCheck, MailX } from "lucide-react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, IconTile, Input, buttonClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import { authClient } from "@/lib/auth-client";
import { routes } from "@/lib/site";
import { authErrorMessage, callAuth } from "./errors";
import { FormAlert, focusFirstInvalid } from "./form-alert";
import { validateEmail } from "./validation";

const ID = "recuperar";

export interface ForgotFormProps {
  /** Modo demo: el correo no se envía, el enlace aparece en la consola del servidor. */
  demo: boolean;
  /** Se puede entrar con un código por correo (alternativa sin contraseña). */
  codeAvailable: boolean;
}

export function ForgotForm({ demo, codeAvailable }: ForgotFormProps) {
  const reduced = useReducedMotion();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { t, lang } = useI18n();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const invalid = validateEmail(email, lang);
    setError(invalid);
    setFormError(null);
    if (invalid) {
      focusFirstInvalid(["email"], { email: invalid }, ID);
      return;
    }
    setSubmitting(true);
    const address = email.trim();
    const { error: authError } = await callAuth(() =>
      authClient.requestPasswordReset({ email: address, redirectTo: routes.reset }),
    );
    setSubmitting(false);
    // Solo se informa de errores que no revelan si la cuenta existe (red, límite, formato, envío).
    if (
      authError &&
      (authError.status === 0 ||
        authError.status === 429 ||
        authError.code === "NETWORK_ERROR" ||
        (authError.status ?? 0) >= 500)
    ) {
      setFormError(
        (authError.status ?? 0) >= 500
          ? t("No hemos podido enviar el correo ahora mismo. Inténtalo de nuevo en unos minutos.", "We couldn't send the email right now. Try again in a few minutes.")
          : authErrorMessage(authError, "forgot", lang).message,
      );
      return;
    }
    if (authError?.code === "INVALID_EMAIL") {
      setError(authErrorMessage(authError, "forgot", lang).message);
      focusFirstInvalid(["email"], { email: "x" }, ID);
      return;
    }
    setSentTo(address);
  }

  if (sentTo) {
    return (
      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col gap-5"
        role="status"
        aria-live="polite"
      >
        <IconTile icon={MailCheck} size="lg" />
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl font-bold tracking-tight text-fg">{t("Revisa tu correo", "Check your email")}</h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">
            {t("Si hay una cuenta con contraseña para", "If there's an account with a password for")}{" "}
            <strong className="font-semibold text-fg break-all">{sentTo}</strong>
            {t(
              ", te hemos enviado un enlace para elegir una nueva. Caduca en 1 hora. Mira también en la carpeta de spam.",
              ", we've sent you a link to choose a new one. It expires in 1 hour. Check your spam folder too.",
            )}
          </p>
          {demo && (
            <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
              {t("Modo demo: no se envía correo. El enlace aparece en la consola del servidor.", "Demo mode: no email is sent. The link appears in the server console.")}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href={routes.login} className={cn(buttonClasses(), "flex-1")}>
            {t("Volver a entrar", "Back to sign in")}
          </Link>
          <Button variant="ghost" onClick={() => setSentTo(null)}>
            {t("Usar otro correo", "Use another email")}
          </Button>
        </div>
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormAlert>{formError}</FormAlert>
      <Field label={t("Correo electrónico", "Email")} error={error} id={`${ID}-email`}>
        <Input
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t("nombre@correo.com", "name@email.com")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>
      {demo && (
        <p className="text-sm text-fg-subtle">{t("Modo demo: no se envía correo; el enlace aparecerá en la consola del servidor.", "Demo mode: no email is sent; the link will appear in the server console.")}</p>
      )}
      <Button type="submit" size="lg" fullWidth loading={submitting}>
        {t("Enviar enlace", "Send link")}
      </Button>
      {codeAvailable && (
        <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm leading-relaxed text-fg-muted">
          {t("No necesitas contraseña para entrar:", "You don't need a password to sign in:")}{" "}
          <Link href={routes.login} className="font-semibold text-brand-fg hover:underline">
            {t("entra con un código por correo", "sign in with an email code")}
          </Link>{" "}
          {t("y, si quieres, crea una nueva después en Ajustes.", "and, if you like, create a new one later in Settings.")}
        </p>
      )}
      <p className="text-center text-[15px] text-fg-muted">
        {t("¿Ya la recuerdas?", "Remembered it?")}{" "}
        <Link href={routes.login} className="font-semibold text-brand-fg hover:underline">
          {t("Entrar", "Sign in")}
        </Link>
      </p>
    </form>
  );
}

/** Sin correo configurado (ni modo demo): no hay forma de recibir un enlace ni un código. */
export function ResetUnavailable({ contactEmail }: { contactEmail: string }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-5">
      <IconTile icon={MailX} size="lg" color="var(--fg-subtle)" />
      <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-fg-muted">
        <p>
          {t("Restablecer la contraseña por correo no está disponible en este momento, y entrar con un código por correo tampoco.", "Resetting your password by email isn't available at the moment, and neither is signing in with an email code.")}
        </p>
        <p>
          {t("Escríbenos a", "Write to us at")}{" "}
          <a
            href={`mailto:${contactEmail}?subject=${encodeURIComponent(t("No puedo entrar en mi cuenta", "I can't sign in to my account"))}`}
            className="font-semibold text-brand-fg underline underline-offset-2 [overflow-wrap:anywhere]"
          >
            {contactEmail}
          </a>{" "}
          {t(
            "desde el correo de tu cuenta y te ayudaremos a recuperar el acceso.",
            "from your account's email address and we'll help you get back in.",
          )}
        </p>
      </div>
      <Link href={routes.login} className={cn(buttonClasses({ variant: "secondary" }), "w-full")}>
        {t("Volver a entrar", "Back to sign in")}
      </Link>
    </div>
  );
}

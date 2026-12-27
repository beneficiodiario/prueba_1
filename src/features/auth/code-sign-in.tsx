"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, Input } from "@/components/ui";
import { CodeStep } from "./code-step";
import { FormAlert, focusFirstInvalid } from "./form-alert";
import { useEmailCode, type UseEmailCodeOptions } from "./use-email-code";
import { validateEmail } from "./validation";

export interface CodeSignInProps {
  idPrefix: string;
  demo: boolean;
  /** Se llama tras entrar con el código (p. ej. para navegar). */
  onSignedIn: UseEmailCodeOptions["onSignedIn"];
  newAccountName?: string;
  /** Campos antes del correo (p. ej. "Nombre" en el registro). */
  beforeEmail?: ReactNode;
  /** Campos tras el correo (p. ej. las casillas de consentimiento). */
  afterEmail?: ReactNode;
  /** Texto bajo el botón "Enviar código" (consentimiento). */
  footnote?: ReactNode;
  /**
   * Valida los campos propios del formulario antes de enviar el código.
   * Recibe si debe mover el foco (false si el correo ya tiene un error). Devuelve false para impedir el envío.
   */
  validateExtras?: (focus: boolean) => boolean;
  /** Mensaje inicial (p. ej. error al volver de Google). */
  initialError?: string | null;
  disabled?: boolean;
  /** Avisa de los cambios de paso (para ocultar enlaces secundarios en el paso del código). */
  onStepChange?: (step: "email" | "code") => void;
}

/** Acceso con código por correo en dos pasos (correo → código), sin recargar la página. */
export function CodeSignIn({
  idPrefix,
  demo,
  onSignedIn,
  newAccountName,
  beforeEmail,
  afterEmail,
  footnote,
  validateExtras,
  initialError = null,
  disabled,
  onStepChange,
}: CodeSignInProps) {
  const reduced = useReducedMotion();
  const { t, lang } = useI18n();
  const controller = useEmailCode({ onSignedIn, newAccountName });
  const { state, send, reset } = controller;
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [initial, setInitial] = useState<string | null>(initialError);
  const focusEmailOnMount = useRef(false);
  const emailId = `${idPrefix}-email`;
  const step = state.sentTo ? "code" : "email";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state.sending || disabled) return;
    setInitial(null);
    const invalid = validateEmail(email, lang);
    setEmailError(invalid);
    const extrasOk = validateExtras ? validateExtras(!invalid) : true;
    if (invalid) {
      focusFirstInvalid(["email"], { email: invalid }, idPrefix);
      return;
    }
    if (!extrasOk) return;
    const sent = await send(email.trim().toLowerCase());
    if (sent) onStepChange?.("code");
  }

  function changeEmail() {
    reset();
    onStepChange?.("email");
    // El campo se monta tras la animación de salida: se enfoca al aparecer (ver `ref`).
    focusEmailOnMount.current = true;
  }

  function emailRefCallback(el: HTMLInputElement | null) {
    if (el && focusEmailOnMount.current) {
      focusEmailOnMount.current = false;
      el.focus();
    }
  }

  const motionProps = {
    initial: reduced ? { opacity: 0 } : { opacity: 0, x: 16 },
    animate: { opacity: 1, x: 0 },
    exit: reduced ? { opacity: 0 } : { opacity: 0, x: -16 },
    transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] as const },
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {step === "email" ? (
        <motion.form key="email" {...motionProps} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <FormAlert>{state.formError ?? initial}</FormAlert>
          {beforeEmail}
          <Field label={t("Correo electrónico", "Email")} error={emailError} id={emailId}>
            <Input
              ref={emailRefCallback}
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="send"
              placeholder={t("nombre@correo.com", "name@email.com")}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(undefined);
              }}
              required
            />
          </Field>
          {afterEmail}
          <Button type="submit" size="lg" fullWidth loading={state.sending} disabled={disabled}>
            {t("Enviar código", "Send code")}
          </Button>
          {footnote}
          <p className="sr-only" aria-live="polite">
            {state.sending ? t("Enviando el código…", "Sending the code…") : ""}
          </p>
        </motion.form>
      ) : (
        <motion.div key="code" {...motionProps}>
          <CodeStep controller={controller} demo={demo} idPrefix={idPrefix} onChangeEmail={changeEmail} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

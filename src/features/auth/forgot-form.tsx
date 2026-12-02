"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { MailCheck, MailX } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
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

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const invalid = validateEmail(email);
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
          ? "No hemos podido enviar el correo ahora mismo. Inténtalo de nuevo en unos minutos."
          : authErrorMessage(authError, "forgot").message,
      );
      return;
    }
    if (authError?.code === "INVALID_EMAIL") {
      setError(authErrorMessage(authError, "forgot").message);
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
          <h2 className="font-display text-xl font-bold tracking-tight text-fg">Revisa tu correo</h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">
            Si hay una cuenta con contraseña para <strong className="font-semibold text-fg break-all">{sentTo}</strong>,
            te hemos enviado un enlace para elegir una nueva. Caduca en 1 hora. Mira también en la carpeta de spam.
          </p>
          {demo && (
            <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
              Modo demo: no se envía correo. El enlace aparece en la consola del servidor.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href={routes.login} className={cn(buttonClasses(), "flex-1")}>
            Volver a entrar
          </Link>
          <Button variant="ghost" onClick={() => setSentTo(null)}>
            Usar otro correo
          </Button>
        </div>
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormAlert>{formError}</FormAlert>
      <Field label="Correo electrónico" error={error} id={`${ID}-email`}>
        <Input
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="nombre@correo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>
      {demo && (
        <p className="text-sm text-fg-subtle">Modo demo: no se envía correo; el enlace aparecerá en la consola del servidor.</p>
      )}
      <Button type="submit" size="lg" fullWidth loading={submitting}>
        Enviar enlace
      </Button>
      {codeAvailable && (
        <p className="rounded-field bg-surface-sunken px-4 py-3 text-sm leading-relaxed text-fg-muted">
          No necesitas contraseña para entrar:{" "}
          <Link href={routes.login} className="font-semibold text-brand-fg hover:underline">
            entra con un código por correo
          </Link>{" "}
          y, si quieres, crea una nueva después en Ajustes.
        </p>
      )}
      <p className="text-center text-[15px] text-fg-muted">
        ¿Ya la recuerdas?{" "}
        <Link href={routes.login} className="font-semibold text-brand-fg hover:underline">
          Entrar
        </Link>
      </p>
    </form>
  );
}

/** Sin correo configurado (ni modo demo): no hay forma de recibir un enlace ni un código. */
export function ResetUnavailable({ contactEmail }: { contactEmail: string }) {
  return (
    <div className="flex flex-col gap-5">
      <IconTile icon={MailX} size="lg" color="var(--fg-subtle)" />
      <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-fg-muted">
        <p>
          Restablecer la contraseña por correo no está disponible en este momento, y entrar con un código por correo
          tampoco.
        </p>
        <p>
          Escríbenos a{" "}
          <a
            href={`mailto:${contactEmail}?subject=${encodeURIComponent("No puedo entrar en mi cuenta")}`}
            className="font-semibold text-brand-fg underline underline-offset-2 [overflow-wrap:anywhere]"
          >
            {contactEmail}
          </a>{" "}
          desde el correo de tu cuenta y te ayudaremos a recuperar el acceso.
        </p>
      </div>
      <Link href={routes.login} className={cn(buttonClasses({ variant: "secondary" }), "w-full")}>
        Volver a entrar
      </Link>
    </div>
  );
}

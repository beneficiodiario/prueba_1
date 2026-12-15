"use client";

import { useEffect, useRef, type ClipboardEvent, type FormEvent } from "react";
import { FlaskConical, MailCheck, RotateCw } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, controlClasses } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CODE_LENGTH, CODE_VALID_MINUTES, codeFromPastedText, resendLabel } from "./code";
import { FormAlert } from "./form-alert";
import type { EmailCodeController } from "./use-email-code";

export interface CodeStepProps {
  controller: EmailCodeController;
  /** Modo demo: muestra el panel "Ver mi código". */
  demo: boolean;
  idPrefix: string;
  /** Texto del botón principal. */
  submitLabel?: string;
  /** Texto que se anuncia mientras se comprueba el código. */
  verifyingLabel?: string;
  /** Vuelve al paso del correo. Si se omite, no se muestra "Cambiar". */
  onChangeEmail?: () => void;
  /** Mueve el foco al campo al montarse (por defecto, sí). */
  autoFocus?: boolean;
}

/** Paso 2 del acceso con código: campo de 6 cifras, reenviar con espera y, en modo demo, "Ver mi código". */
export function CodeStep({
  controller,
  demo,
  idPrefix,
  submitLabel,
  verifyingLabel,
  onChangeEmail,
  autoFocus = true,
}: CodeStepProps) {
  const { state, send, verify, setCode, revealDemoCode } = controller;
  const { t, lang } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const codeId = `${idPrefix}-code`;

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // Tras un fallo o un código nuevo, el foco vuelve al campo para reescribirlo.
  useEffect(() => {
    if (state.codeError || state.notice) inputRef.current?.focus();
  }, [state.codeError, state.notice]);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void verify(state.code);
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = codeFromPastedText(e.clipboardData.getData("text"));
    if (pasted === null) return;
    e.preventDefault();
    setCode(pasted);
  }

  async function resend() {
    if (!state.sentTo || state.cooldown > 0) return;
    await send(state.sentTo, { resend: true });
  }

  const resendDisabled = state.cooldown > 0 || state.sending || state.verifying;

  return (
    <div className="flex flex-col gap-5">
      {/* Tarjeta y avisos en un mismo bloque: un aviso vacío no añade separación. */}
      <div>
        <div className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-e1">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-500/12 text-brand-fg">
            <MailCheck aria-hidden className="size-5" />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-snug text-fg-muted">
            {t("Te hemos enviado un código a", "We've sent a code to")}{" "}
            <strong className="font-semibold text-fg [overflow-wrap:anywhere]">{state.sentTo}</strong>
          </p>
          {onChangeEmail && (
            <button
              type="button"
              onClick={onChangeEmail}
              disabled={state.verifying}
              className="-mr-2 inline-flex min-h-11 shrink-0 items-center rounded-pill px-3 text-sm font-semibold text-brand-fg hover:bg-brand-500/10 disabled:opacity-50"
            >
              {t("Cambiar", "Change")}
            </button>
          )}
        </div>
        <FormAlert className="[&:not(:empty)]:mt-4">{state.formError}</FormAlert>
        <FormAlert tone="success" className="[&:not(:empty)]:mt-4">{state.notice}</FormAlert>
      </div>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Field
          label={t("Código de 6 cifras", "6-digit code")}
          hint={t(
            `Caduca en ${CODE_VALID_MINUTES} minutos. Si no lo ves, mira en spam.`,
            `It expires in ${CODE_VALID_MINUTES} minutes. If you don't see it, check your spam folder.`,
          )}
          error={state.codeError}
          id={codeId}
        >
          <input
            ref={inputRef}
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern={`[0-9]{${CODE_LENGTH}}`}
            enterKeyHint="go"
            autoCorrect="off"
            spellCheck={false}
            placeholder="······"
            value={state.code}
            onChange={(e) => setCode(e.target.value)}
            onPaste={onPaste}
            readOnly={state.verifying}
            className={cn(
              controlClasses,
              "h-16 pl-[0.55em] text-center font-display text-[28px] font-bold tabular-nums tracking-[0.55em]",
              "placeholder:tracking-[0.55em] placeholder:text-fg-subtle/70",
            )}
          />
        </Field>
        <Button type="submit" size="lg" fullWidth loading={state.verifying} disabled={state.needsNewCode}>
          {submitLabel ?? t("Entrar", "Sign in")}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={state.sending ? undefined : <RotateCw aria-hidden />}
          loading={state.sending}
          disabled={resendDisabled}
          onClick={() => void resend()}
          className={cn("-ml-3", state.needsNewCode && state.cooldown === 0 && "text-brand-fg")}
        >
          <span className="tabular-nums">{resendLabel(state.cooldown, lang)}</span>
        </Button>
      </div>

      {demo && (
        <div className="flex flex-col gap-3 rounded-card border border-dashed border-warning/45 bg-warning/8 p-4">
          <div className="flex items-start gap-2.5">
            <FlaskConical aria-hidden className="mt-0.5 size-[18px] shrink-0 text-warning-fg" />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold text-fg">{t("Modo demo: no se envía correo", "Demo mode: no email is sent")}</p>
              <p className="text-sm leading-snug text-fg-muted">
                {t("Este servidor no tiene correo configurado. Puedes ver aquí el código que te habríamos enviado.", "This server has no email set up. You can see here the code we would have sent you.")}
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={state.demoLoading}
            disabled={state.verifying}
            onClick={() => void revealDemoCode()}
            className="self-start"
          >
            {t("Ver mi código", "Show my code")}
          </Button>
        </div>
      )}

      <p className="sr-only" aria-live="assertive">
        {state.codeError ?? ""}
      </p>
      <p className="sr-only" aria-live="polite">
        {state.verifying ? (verifyingLabel ?? t("Comprobando el código…", "Checking the code…")) : ""}
      </p>
    </div>
  );
}

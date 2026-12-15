"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Mail } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Field, Input } from "@/components/ui";
import { applyReferralAction } from "@/features/profile/actions";
import { applyReferralBestEffort, withReferral } from "@/features/profile/ui-logic";
import { authClient } from "@/lib/auth-client";
import { routes } from "@/lib/site";
import { CodeSignIn } from "./code-sign-in";
import { authErrorMessage, callAuth, type AuthErrorField } from "./errors";
import { FormAlert, focusFirstInvalid } from "./form-alert";
import type { SignInMethods } from "./methods";
import { PasswordInput } from "./password-input";
import { AuthDivider, SocialButtons } from "./social-buttons";
import { validateEmail } from "./validation";

type Fields = "email" | "password";
const ORDER: readonly Fields[] = ["email", "password"];
const ID = "login";
const CODE_ID = "login-codigo";

const linkClass = "font-medium text-fg underline underline-offset-2 hover:text-brand-fg";
const switchClass =
  "inline-flex min-h-11 items-center justify-center gap-2 self-center rounded-pill px-4 text-[15px] font-semibold text-brand-fg transition-colors hover:bg-brand-500/10 [&_svg]:size-[18px]";

export interface LoginFormProps {
  methods: SignInMethods;
  /** Destino tras entrar, ya validado con `safeNextPath`. */
  next: string;
  /** Mensaje si se vuelve de Google/X con error. */
  oauthError: string | null;
  /**
   * Código de invitación de la URL (`?ref=`), ya validado. Quien crea su cuenta entrando con un código
   * también cuenta como invitada: se aplica justo tras entrar (el servidor ignora cuentas antiguas).
   */
  referral?: string | null;
}

export function LoginForm({ methods, next, oauthError, referral = null }: LoginFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"code" | "password">(methods.primary);
  const [step, setStep] = useState<"email" | "code">("email");
  const [socialError, setSocialError] = useState<string | null>(null);
  const { t } = useI18n();

  const registerHref = withReferral(
    next === routes.app ? routes.register : `${routes.register}?next=${encodeURIComponent(next)}`,
    referral,
  );
  function switchMode(to: "code" | "password") {
    setMode(to);
    // El botón que se ha pulsado desaparece: el foco pasa al correo del otro formulario.
    requestAnimationFrame(() => document.getElementById(to === "code" ? `${CODE_ID}-email` : `${ID}-email`)?.focus());
  }
  const goNext = async () => {
    await applyReferralBestEffort(referral, applyReferralAction);
    router.replace(next);
    router.refresh();
  };

  return (
    <div className="flex flex-col">
      <FormAlert className={socialError ? "mb-4" : undefined}>{socialError}</FormAlert>
      {step === "email" && (
        <SocialButtons
          providers={{ google: methods.google, x: methods.x }}
          callbackURL={next}
          errorCallbackURL={routes.login}
          onError={setSocialError}
          divider={<AuthDivider />}
        />
      )}

      {mode === "code" ? (
        <>
          <CodeSignIn
            idPrefix={CODE_ID}
            demo={methods.demo}
            onSignedIn={goNext}
            initialError={oauthError}
            onStepChange={setStep}
            footnote={
              <p className="text-center text-[13px] leading-relaxed text-fg-subtle">
                {t("Al continuar aceptas los", "By continuing you accept the")}{" "}
                <Link href={routes.legal.terms} className={linkClass}>
                  {t("Términos", "Terms")}
                </Link>{" "}
                {t("y la", "and the")}{" "}
                <Link href={routes.legal.privacy} className={linkClass}>
                  {t("Política de privacidad", "Privacy policy")}
                </Link>{" "}
                {t("y confirmas que tienes 14 años o más.", "and confirm that you are 14 or older.")}
              </p>
            }
          />
          {step === "email" && (
            <button type="button" onClick={() => switchMode("password")} className={`${switchClass} mt-4`}>
              <KeyRound aria-hidden />
              {t("Entrar con contraseña", "Sign in with a password")}
            </button>
          )}
        </>
      ) : (
        <>
          <PasswordLogin next={next} initialError={oauthError} codeAvailable={methods.code} />
          {methods.code && (
            <button type="button" onClick={() => switchMode("code")} className={`${switchClass} mt-4`}>
              <Mail aria-hidden />
              {t("Entrar con un código por correo", "Sign in with an email code")}
            </button>
          )}
        </>
      )}

      {step === "email" && (
        <p className="mt-6 text-center text-[15px] text-fg-muted">
          {t("¿Aún no tienes cuenta?", "Don't have an account yet?")}{" "}
          <Link href={registerHref} className="font-semibold text-brand-fg hover:underline">
            {t("Crear cuenta", "Create account")}
          </Link>
        </p>
      )}
      {step === "email" && mode === "password" && (methods.google || methods.x) && (
        <p className="mt-4 text-center text-xs leading-relaxed text-fg-subtle">
          {t(
            "Si entras por primera vez con Google o X se crea tu cuenta y aceptas los",
            "If you sign in with Google or X for the first time, your account is created and you accept the",
          )}{" "}
          <Link href={routes.legal.terms} className="underline hover:text-fg">
            {t("Términos", "Terms")}
          </Link>{" "}
          {t("y la", "and the")}{" "}
          <Link href={routes.legal.privacy} className="underline hover:text-fg">
            {t("Política de privacidad", "Privacy policy")}
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/** Acceso con correo y contraseña (método secundario, o el principal si no hay correo configurado). */
function PasswordLogin({
  next,
  initialError,
  codeAvailable,
}: {
  next: string;
  initialError: string | null;
  codeAvailable: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [formError, setFormError] = useState<string | null>(initialError);
  const [submitting, setSubmitting] = useState(false);
  const { t, lang } = useI18n();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const found: Partial<Record<Fields, string>> = {
      email: validateEmail(email, lang),
      password: password ? undefined : t("Escribe tu contraseña.", "Enter your password."),
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      focusFirstInvalid(ORDER, found, ID);
      return;
    }

    setSubmitting(true);
    const { error } = await callAuth(() => authClient.signIn.email({ email: email.trim(), password }));
    if (error) {
      const info = authErrorMessage(error, "signIn", lang);
      const field = toField(info.field);
      if (field) {
        const fieldErrors = { [field]: info.message };
        setErrors(fieldErrors);
        focusFirstInvalid(ORDER, fieldErrors, ID);
      } else if ((error.code ?? "").toUpperCase() === "INVALID_EMAIL_OR_PASSWORD" && codeAvailable) {
        // Las cuentas creadas con un código no tienen contraseña: se lo decimos sin revelar si existe.
        setFormError(
          `${info.message} ${t(
            "Si creaste la cuenta con un código, no tiene contraseña: entra con un código por correo.",
            "If you created the account with a code, it has no password: sign in with an email code.",
          )}`,
        );
      } else {
        setFormError(info.message);
      }
      setSubmitting(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormAlert>{formError}</FormAlert>
      <Field label={t("Correo electrónico", "Email")} error={errors.email} id={`${ID}-email`}>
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
      <div className="flex flex-col gap-2">
        <Field label={t("Contraseña", "Password")} error={errors.password} id={`${ID}-password`}>
          <PasswordInput
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Link
          href={routes.forgot}
          className="-mx-1 inline-flex min-h-11 w-fit items-center rounded-pill px-1 text-sm font-medium text-brand-fg hover:underline"
        >
          {t("¿Has olvidado la contraseña?", "Forgot your password?")}
        </Link>
      </div>
      <Button type="submit" size="lg" fullWidth loading={submitting}>
        {t("Entrar", "Sign in")}
      </Button>
      <p className="sr-only" aria-live="polite">
        {submitting ? t("Entrando…", "Signing in…") : ""}
      </p>
    </form>
  );
}

function toField(field: AuthErrorField | undefined): Fields | null {
  if (field === "email") return "email";
  if (field === "password") return "password";
  return null;
}

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Mail } from "lucide-react";
import { Button, Checkbox, Field, FieldError, Input } from "@/components/ui";
import { applyReferralAction } from "@/features/profile/actions";
import { applyReferralBestEffort, withReferral } from "@/features/profile/ui-logic";
import { authClient } from "@/lib/auth-client";
import { routes } from "@/lib/site";
import { CodeSignIn } from "./code-sign-in";
import { authErrorMessage, callAuth } from "./errors";
import { FormAlert, focusFirstInvalid } from "./form-alert";
import type { SignInMethods } from "./methods";
import { PasswordInput } from "./password-input";
import { AuthDivider, SocialButtons } from "./social-buttons";
import { StrengthMeter } from "./strength-meter";
import { validateEmail, validateName, validateNewPassword } from "./validation";

type Fields = "name" | "email" | "password" | "terms" | "age";
const ORDER: readonly Fields[] = ["name", "email", "password", "terms", "age"];
const ID = "registro";
const CODE_ID = "registro-codigo";
const MAX_NAME = 80;

const legalLink = "font-medium text-brand-fg underline underline-offset-2";
const switchClass =
  "inline-flex min-h-11 items-center justify-center gap-2 self-center rounded-pill px-4 text-[15px] font-semibold text-brand-fg transition-colors hover:bg-brand-500/10 [&_svg]:size-[18px]";

export interface RegisterFormProps {
  methods: SignInMethods;
  next: string;
  oauthError: string | null;
  /** Código de invitación de la URL (`?ref=`), ya validado; se aplica justo tras crear la cuenta. */
  referral?: string | null;
}

/** Nombre opcional (acceso con código): solo se valida la longitud. */
function validateOptionalName(value: string): string | undefined {
  return value.trim().length > MAX_NAME ? `El nombre es demasiado largo: máximo ${MAX_NAME} caracteres.` : undefined;
}

export function RegisterForm({ methods, next, oauthError, referral = null }: RegisterFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"code" | "password">(methods.primary);
  const [step, setStep] = useState<"email" | "code">("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [age, setAge] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [formError, setFormError] = useState<string | null>(oauthError);
  const [submitting, setSubmitting] = useState(false);

  const loginHref = withReferral(
    next === routes.app ? routes.login : `${routes.login}?next=${encodeURIComponent(next)}`,
    referral,
  );
  const prefix = mode === "code" ? CODE_ID : ID;

  function consentErrors(): Partial<Record<Fields, string>> {
    return {
      terms: terms ? undefined : "Para crear la cuenta tienes que aceptar los Términos y la Política de privacidad.",
      age: age ? undefined : "Necesitas tener 14 años o más para usar la aplicación.",
    };
  }

  /** Para Google/X también se exigen las dos casillas antes de salir hacia el proveedor. */
  function checkConsentForSocial(): boolean {
    const found = consentErrors();
    setErrors(found);
    if (found.terms || found.age) {
      setFormError("Marca las dos casillas de abajo para continuar con Google o X.");
      focusFirstInvalid(ORDER, found, prefix);
      return false;
    }
    setFormError(null);
    return true;
  }

  /** Paso 1 del código: nombre (opcional) y casillas. El correo lo valida `CodeSignIn`. */
  function validateCodeExtras(focus: boolean): boolean {
    const found: Partial<Record<Fields, string>> = { name: validateOptionalName(name), ...consentErrors() };
    setErrors(found);
    setFormError(null);
    const ok = !Object.values(found).some(Boolean);
    if (!ok && focus) focusFirstInvalid(ORDER, found, CODE_ID);
    return ok;
  }

  async function afterCodeSignIn() {
    const trimmed = name.trim();
    // Primera vez con código: la cuenta se crea sin nombre. Si lo ha escrito, se guarda ahora.
    if (trimmed) await callAuth(() => authClient.updateUser({ name: trimmed }));
    await applyReferralBestEffort(referral, applyReferralAction);
    router.replace(next);
    router.refresh();
  }

  async function onPasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const found: Partial<Record<Fields, string>> = {
      name: validateName(name),
      email: validateEmail(email),
      password: validateNewPassword(password),
      ...consentErrors(),
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean)) {
      focusFirstInvalid(ORDER, found, ID);
      return;
    }

    setSubmitting(true);
    const { error } = await callAuth(() => authClient.signUp.email({ name: name.trim(), email: email.trim(), password }));
    if (error) {
      const info = authErrorMessage(error, "signUp");
      if (info.field === "email" || info.field === "password") {
        const fieldErrors = { [info.field]: info.message };
        setErrors(fieldErrors);
        focusFirstInvalid(ORDER, fieldErrors, ID);
      } else {
        setFormError(info.message);
      }
      setSubmitting(false);
      return;
    }
    await applyReferralBestEffort(referral, applyReferralAction);
    router.replace(next);
    router.refresh();
  }

  function switchMode(to: "code" | "password") {
    setMode(to);
    setErrors({});
    setFormError(null);
    requestAnimationFrame(() => document.getElementById(`${to === "code" ? CODE_ID : ID}-name`)?.focus());
  }

  const nameField = (
    <Field
      label={mode === "code" ? "Nombre (opcional)" : "Nombre"}
      error={errors.name}
      id={`${prefix}-name`}
    >
      <Input
        name="name"
        autoComplete="name"
        autoCapitalize="words"
        placeholder="Cómo quieres que te llamemos"
        maxLength={MAX_NAME}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required={mode === "password"}
      />
    </Field>
  );

  const consentFields = (
    <fieldset className="flex flex-col gap-1">
      <legend className="sr-only">Consentimientos obligatorios</legend>
      <Checkbox
        id={`${prefix}-terms`}
        name="terms"
        checked={terms}
        onCheckedChange={(v) => {
          setTerms(v);
          if (v) setErrors((prev) => ({ ...prev, terms: undefined }));
        }}
        label={
          <>
            He leído y acepto los{" "}
            <Link href={routes.legal.terms} target="_blank" rel="noopener" className={legalLink}>
              Términos
            </Link>{" "}
            y la{" "}
            <Link href={routes.legal.privacy} target="_blank" rel="noopener" className={legalLink}>
              Política de privacidad
            </Link>
          </>
        }
      />
      {/* La casilla no admite aria-describedby: el aviso va en una región viva para que se anuncie. */}
      <div aria-live="polite">{errors.terms && <FieldError id={`${prefix}-terms-error`}>{errors.terms}</FieldError>}</div>
      <Checkbox
        id={`${prefix}-age`}
        name="age"
        checked={age}
        onCheckedChange={(v) => {
          setAge(v);
          if (v) setErrors((prev) => ({ ...prev, age: undefined }));
        }}
        label="Tengo 14 años o más"
      />
      <div aria-live="polite">{errors.age && <FieldError id={`${prefix}-age-error`}>{errors.age}</FieldError>}</div>
    </fieldset>
  );

  return (
    <div className="flex flex-col">
      {step === "email" && (
        <SocialButtons
          providers={{ google: methods.google, x: methods.x }}
          callbackURL={next}
          errorCallbackURL={routes.register}
          onBeforeStart={checkConsentForSocial}
          onError={setFormError}
          disabled={submitting}
          divider={<AuthDivider>o regístrate con tu correo</AuthDivider>}
        />
      )}

      {mode === "code" ? (
        <>
          {/* Errores de Google/X o del retorno OAuth; los del código los muestra `CodeSignIn`. */}
          <FormAlert className={formError ? "mb-4" : undefined}>{formError}</FormAlert>
          <CodeSignIn
            idPrefix={CODE_ID}
            demo={methods.demo}
            onSignedIn={afterCodeSignIn}
            onStepChange={setStep}
            beforeEmail={nameField}
            afterEmail={consentFields}
            validateExtras={validateCodeExtras}
          />
          {step === "email" && (
            <button type="button" onClick={() => switchMode("password")} className={`${switchClass} mt-4`}>
              <KeyRound aria-hidden />
              Prefiero usar contraseña
            </button>
          )}
        </>
      ) : (
        <>
          <form onSubmit={onPasswordSubmit} noValidate className="flex flex-col gap-4">
            <FormAlert>{formError}</FormAlert>
            {nameField}
            <Field label="Correo electrónico" error={errors.email} id={`${ID}-email`}>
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
            <div className="flex flex-col gap-2.5">
              <Field label="Contraseña" error={errors.password} id={`${ID}-password`}>
                <PasswordInput
                  name="password"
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
            {consentFields}
            <Button type="submit" size="lg" fullWidth loading={submitting}>
              Crear cuenta
            </Button>
            <p className="sr-only" aria-live="polite">
              {submitting ? "Creando la cuenta…" : ""}
            </p>
          </form>
          {methods.code && (
            <button type="button" onClick={() => switchMode("code")} className={`${switchClass} mt-4`}>
              <Mail aria-hidden />
              Prefiero recibir un código por correo
            </button>
          )}
        </>
      )}

      {step === "email" && (
        <p className="mt-6 text-center text-[15px] text-fg-muted">
          ¿Ya tienes cuenta?{" "}
          <Link href={loginHref} className="font-semibold text-brand-fg hover:underline">
            Entrar
          </Link>
        </p>
      )}
    </div>
  );
}

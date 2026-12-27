"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { authClient } from "@/lib/auth-client";
import { MAX_CODE_ATTEMPTS, cooldownRemaining, isCompleteCode, normalizeCode } from "./code";
import { CODE_ERROR, authErrorMessage, callAuth, codeNeedsResend, type AuthErrorLike } from "./errors";

export interface EmailCodeState {
  /** Correo al que se envió el último código (null antes de enviarlo). */
  sentTo: string | null;
  code: string;
  sending: boolean;
  verifying: boolean;
  /** Error ligado al campo del código (se anuncia y marca el campo). */
  codeError: string | null;
  /** Error general (red, límite, envío del correo). */
  formError: string | null;
  /** Aviso amable ("Te hemos enviado un código nuevo"). */
  notice: string | null;
  /** Segundos que faltan para poder reenviar. */
  cooldown: number;
  /** El código actual ya no sirve (caducado o demasiados fallos): hay que pedir otro. */
  needsNewCode: boolean;
  demoLoading: boolean;
}

export interface UseEmailCodeOptions {
  /** Nombre con el que nace la cuenta si el correo es nuevo. En una que ya existe no cambia nada. */
  newAccountName?: string;
  /** Se llama tras entrar con el código (la cookie de sesión ya está puesta). */
  onSignedIn: (account: { name: string }) => Promise<void> | void;
}

/**
 * Lógica del acceso con código de 6 cifras: enviar, reenviar con espera, comprobar
 * (al escribir la sexta cifra), contar fallos y, en modo demo, leer el código en pantalla.
 */
export function useEmailCode({ onSignedIn, newAccountName }: UseEmailCodeOptions) {
  const { t, lang } = useI18n();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [code, setCodeState] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wrong, setWrong] = useState(0);
  const [needsNewCode, setNeedsNewCode] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const busy = useRef(false);
  const onSignedInRef = useRef(onSignedIn);
  useEffect(() => {
    onSignedInRef.current = onSignedIn;
  }, [onSignedIn]);

  const cooldown = cooldownRemaining(sentAt, now);

  // Reloj de la espera para reenviar: solo corre mientras queda tiempo.
  useEffect(() => {
    if (sentAt === null) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(() => {
      tick();
      if (cooldownRemaining(sentAt, Date.now()) === 0) clearInterval(id);
    }, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [sentAt]);

  /** Pide un código para `email`. Devuelve true si se envió. */
  const send = useCallback(async (email: string, opts: { resend?: boolean } = {}): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    setSending(true);
    setFormError(null);
    setCodeError(null);
    setNotice(null);
    const { error } = await callAuth(() => authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" }));
    setSending(false);
    busy.current = false;
    if (error) {
      setFormError(authErrorMessage(error, "sendCode", lang).message);
      return false;
    }
    const at = Date.now();
    setSentTo(email);
    setSentAt(at);
    setNow(at);
    setCodeState("");
    setWrong(0);
    setNeedsNewCode(false);
    if (opts.resend) setNotice(t(`Te hemos enviado un código nuevo a ${email}. El anterior ya no sirve.`, `We've sent a new code to ${email}. The previous one no longer works.`));
    return true;
  }, [t, lang]);

  const handleVerifyError = useCallback((error: AuthErrorLike) => {
    const info = authErrorMessage(error, "verifyCode", lang);
    const code = (error.code ?? "").toUpperCase();
    if (codeNeedsResend(error)) {
      setNeedsNewCode(true);
      setCodeError(info.message);
      return;
    }
    if (code === CODE_ERROR.invalid) {
      const next = wrong + 1;
      setWrong(next);
      if (next >= MAX_CODE_ATTEMPTS) {
        setNeedsNewCode(true);
        setCodeError(authErrorMessage({ code: CODE_ERROR.tooManyAttempts }, "verifyCode", lang).message);
      } else {
        const left = MAX_CODE_ATTEMPTS - next;
        setCodeError(
          t(
            `${info.message} Te ${left === 1 ? "queda 1 intento" : `quedan ${left} intentos`}.`,
            `${info.message} ${left === 1 ? "1 attempt" : `${left} attempts`} left.`,
          ),
        );
      }
      setCodeState("");
      return;
    }
    if (info.field === "code") setCodeError(info.message);
    else setFormError(info.message);
  }, [wrong, t, lang]);

  /** Comprueba el código y entra. */
  const verify = useCallback(
    async (value: string) => {
      if (!sentTo || busy.current) return;
      if (!isCompleteCode(value)) {
        setCodeError(t("Escribe las 6 cifras del código que te hemos enviado.", "Enter the 6 digits of the code we sent you."));
        return;
      }
      if (needsNewCode) {
        setCodeError(t("Este código ya no sirve. Pide uno nuevo con «Reenviar código».", "This code no longer works. Request a new one with “Resend code”."));
        return;
      }
      busy.current = true;
      setVerifying(true);
      setCodeError(null);
      setFormError(null);
      setNotice(null);
      const { data, error } = await callAuth(() => authClient.signIn.emailOtp({ email: sentTo, otp: value, name: newAccountName }));
      if (error) {
        busy.current = false;
        setVerifying(false);
        handleVerifyError(error);
        return;
      }
      // Tras entrar se mantiene "comprobando" (y bloqueado) mientras la página navega.
      try {
        await onSignedInRef.current({ name: data?.user.name ?? "" });
      } catch {
        busy.current = false;
        setVerifying(false);
        setFormError(t("El código es correcto, pero algo ha fallado después. Recarga la página.", "The code is right, but something failed afterwards. Reload the page."));
      }
    },
    [sentTo, needsNewCode, newAccountName, handleVerifyError, t],
  );

  /** Cambia el valor del campo. Ignora letras; con la sexta cifra comprueba el código solo. */
  const setCode = useCallback(
    (raw: string) => {
      const normalized = normalizeCode(raw);
      if (normalized === null) return;
      setCodeState(normalized);
      if (codeError && !needsNewCode) setCodeError(null);
      if (isCompleteCode(normalized) && !needsNewCode) void verify(normalized);
    },
    [codeError, needsNewCode, verify],
  );

  /** Modo demo: lee el código del buzón de demostración y lo rellena. */
  const revealDemoCode = useCallback(async () => {
    if (!sentTo) return;
    setDemoLoading(true);
    setFormError(null);
    let response: Response;
    try {
      // El correo va en el cuerpo, no en la dirección (no queda en historial ni en registros).
      response = await fetch("/api/dev/outbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: sentTo }),
        cache: "no-store",
        credentials: "same-origin",
      });
    } catch {
      setDemoLoading(false);
      setFormError(authErrorMessage({ code: "NETWORK_ERROR", status: 0 }, undefined, lang).message);
      return;
    }
    const body = (await response.json().catch(() => null)) as { code?: unknown; error?: unknown } | null;
    setDemoLoading(false);
    if (!response.ok || typeof body?.code !== "string") {
      setFormError(
        typeof body?.error === "string"
          ? body.error
          : response.status === 429
            ? t("Has pedido el código demasiadas veces. Espera un minuto.", "You've requested the code too many times. Wait a minute.")
            : t("No hemos encontrado tu código. Pide uno nuevo con «Reenviar código».", "We couldn't find your code. Request a new one with “Resend code”."),
      );
      return;
    }
    setCode(body.code);
  }, [sentTo, setCode, t, lang]);

  /** Vuelve al paso del correo (para cambiarlo). */
  const reset = useCallback(() => {
    busy.current = false;
    setSending(false);
    setVerifying(false);
    setSentTo(null);
    setSentAt(null);
    setCodeState("");
    setCodeError(null);
    setFormError(null);
    setNotice(null);
    setWrong(0);
    setNeedsNewCode(false);
  }, []);

  const state: EmailCodeState = {
    sentTo,
    code,
    sending,
    verifying,
    codeError,
    formError,
    notice,
    cooldown,
    needsNewCode,
    demoLoading,
  };

  return { state, send, verify, setCode, revealDemoCode, reset, setFormError };
}

export type EmailCodeController = ReturnType<typeof useEmailCode>;

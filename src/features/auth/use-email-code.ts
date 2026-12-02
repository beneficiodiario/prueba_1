"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  /** Se llama tras entrar con el código (la cookie de sesión ya está puesta). */
  onSignedIn: () => Promise<void> | void;
}

/**
 * Lógica del acceso con código de 6 cifras: enviar, reenviar con espera, comprobar
 * (al escribir la sexta cifra), contar fallos y, en modo demo, leer el código en pantalla.
 */
export function useEmailCode({ onSignedIn }: UseEmailCodeOptions) {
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
      setFormError(authErrorMessage(error, "sendCode").message);
      return false;
    }
    const at = Date.now();
    setSentTo(email);
    setSentAt(at);
    setNow(at);
    setCodeState("");
    setWrong(0);
    setNeedsNewCode(false);
    if (opts.resend) setNotice(`Te hemos enviado un código nuevo a ${email}. El anterior ya no sirve.`);
    return true;
  }, []);

  const handleVerifyError = useCallback((error: AuthErrorLike) => {
    const info = authErrorMessage(error, "verifyCode");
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
        setCodeError(authErrorMessage({ code: CODE_ERROR.tooManyAttempts }, "verifyCode").message);
      } else {
        const left = MAX_CODE_ATTEMPTS - next;
        setCodeError(`${info.message} Te ${left === 1 ? "queda 1 intento" : `quedan ${left} intentos`}.`);
      }
      setCodeState("");
      return;
    }
    if (info.field === "code") setCodeError(info.message);
    else setFormError(info.message);
  }, [wrong]);

  /** Comprueba el código y entra. */
  const verify = useCallback(
    async (value: string) => {
      if (!sentTo || busy.current) return;
      if (!isCompleteCode(value)) {
        setCodeError("Escribe las 6 cifras del código que te hemos enviado.");
        return;
      }
      if (needsNewCode) {
        setCodeError("Este código ya no sirve. Pide uno nuevo con «Reenviar código».");
        return;
      }
      busy.current = true;
      setVerifying(true);
      setCodeError(null);
      setFormError(null);
      setNotice(null);
      const { error } = await callAuth(() => authClient.signIn.emailOtp({ email: sentTo, otp: value }));
      if (error) {
        busy.current = false;
        setVerifying(false);
        handleVerifyError(error);
        return;
      }
      // Tras entrar se mantiene "comprobando" (y bloqueado) mientras la página navega.
      try {
        await onSignedInRef.current();
      } catch {
        busy.current = false;
        setVerifying(false);
        setFormError("El código es correcto, pero algo ha fallado después. Recarga la página.");
      }
    },
    [sentTo, needsNewCode, handleVerifyError],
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
      setFormError(authErrorMessage({ code: "NETWORK_ERROR", status: 0 }).message);
      return;
    }
    const body = (await response.json().catch(() => null)) as { code?: unknown; error?: unknown } | null;
    setDemoLoading(false);
    if (!response.ok || typeof body?.code !== "string") {
      setFormError(
        typeof body?.error === "string"
          ? body.error
          : response.status === 429
            ? "Has pedido el código demasiadas veces. Espera un minuto."
            : "No hemos encontrado tu código. Pide uno nuevo con «Reenviar código».",
      );
      return;
    }
    setCode(body.code);
  }, [sentTo, setCode]);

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

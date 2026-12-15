/**
 * Errores de better-auth 1.7 con mensajes propios, en el idioma de la persona.
 * Nunca se muestra el texto original de la librería.
 */

import { DEFAULT_LANG, translator, type Lang } from "@/lib/i18n";

/** Forma mínima de un error del cliente de better-auth (`{ data, error }`) o de `APIError.body`. */
export interface AuthErrorLike {
  code?: string | null;
  status?: number | null;
  message?: string | null;
}

export type AuthAction =
  | "signIn"
  | "signUp"
  | "forgot"
  | "reset"
  | "changePassword"
  | "setPassword"
  | "deleteUser"
  | "updateUser"
  | "revokeSessions"
  | "signOut"
  /** Pedir el código de 6 cifras por correo. */
  | "sendCode"
  /** Entrar con el código de 6 cifras. */
  | "verifyCode";

export type AuthErrorField = "email" | "password" | "name" | "currentPassword" | "newPassword" | "token" | "code";

/** Códigos del plugin de código por correo de better-auth 1.7 (`EMAIL_OTP_ERROR_CODES`). */
export const CODE_ERROR = {
  invalid: "INVALID_OTP",
  expired: "OTP_EXPIRED",
  tooManyAttempts: "TOO_MANY_ATTEMPTS",
} as const;

/**
 * Topes de envío de correo de Velora (ver `reserveMailSend` en el servidor):
 * por destinatario (cada 15 minutos y cada 24 horas), por conexión y global del día.
 */
export const MAIL_LIMIT_CODES = {
  recipient: "EMAIL_RECIPIENT_LIMIT",
  recipientDay: "EMAIL_RECIPIENT_DAILY_LIMIT",
  ip: "EMAIL_IP_DAILY_LIMIT",
  daily: "EMAIL_DAILY_LIMIT",
} as const;

/** El correo con el código no ha podido salir (ver `mailFailureHook` en el servidor). */
export const MAIL_SEND_FAILED = "EMAIL_SEND_FAILED";

function mailLimitMessage(code: string, action: AuthAction | undefined, lang: Lang): string | null {
  const t = translator(lang);
  const forgot = action === "forgot";
  switch (code) {
    case MAIL_LIMIT_CODES.recipient:
      return forgot
        ? t("Has pedido demasiados correos para esta dirección. Espera unos minutos e inténtalo de nuevo.", "You've requested too many emails for this address. Wait a few minutes and try again.")
        : t("Has pedido demasiados códigos para este correo. Espera unos minutos e inténtalo de nuevo.", "You've requested too many codes for this email. Wait a few minutes and try again.");
    case MAIL_LIMIT_CODES.recipientDay:
      return forgot
        ? t("Hoy ya has pedido demasiados correos para esta dirección. Inténtalo de nuevo mañana.", "You've requested too many emails for this address today. Try again tomorrow.")
        : t("Hoy ya has pedido demasiados códigos para este correo. Entra con tu contraseña o inténtalo mañana.", "You've requested too many codes for this email today. Sign in with your password or try again tomorrow.");
    case MAIL_LIMIT_CODES.ip:
      return forgot
        ? t("Desde esta conexión ya se han pedido demasiados correos hoy. Inténtalo de nuevo mañana o desde otra red.", "Too many emails have been requested from this connection today. Try again tomorrow or from another network.")
        : t("Desde esta conexión ya se han pedido demasiados códigos hoy. Entra con tu contraseña, o inténtalo mañana o desde otra red.", "Too many codes have been requested from this connection today. Sign in with your password, or try again tomorrow or from another network.");
    case MAIL_LIMIT_CODES.daily:
      return forgot
        ? t("Hoy ya no podemos enviar más correos. Inténtalo de nuevo mañana.", "We can't send any more emails today. Try again tomorrow.")
        : t("Hoy ya no podemos enviar más correos. Entra con tu contraseña o inténtalo mañana.", "We can't send any more emails today. Sign in with your password or try again tomorrow.");
    default:
      return null;
  }
}

/** ¿Este error obliga a pedir un código nuevo (el actual ya no sirve)? */
export function codeNeedsResend(error: AuthErrorLike | null | undefined): boolean {
  const code = (error?.code ?? "").toUpperCase();
  return code === CODE_ERROR.expired || code === CODE_ERROR.tooManyAttempts;
}

export interface AuthErrorInfo {
  message: string;
  /** Campo del formulario al que se asocia el error (para marcarlo con aria-invalid), si procede. */
  field?: AuthErrorField;
}

/** Código sintético para fallos de red (la petición ni siquiera llegó al servidor). */
export const NETWORK_ERROR_CODE = "NETWORK_ERROR";

export const NETWORK_ERROR: AuthErrorLike = { code: NETWORK_ERROR_CODE, status: 0 };

function passwordField(action?: AuthAction): AuthErrorField {
  return action === "changePassword" || action === "reset" || action === "setPassword" ? "newPassword" : "password";
}

/** Convierte un error de better-auth (o un fallo de red) en un mensaje claro. */
export function authErrorMessage(
  error: AuthErrorLike | null | undefined,
  action?: AuthAction,
  lang: Lang = DEFAULT_LANG,
): AuthErrorInfo {
  const t = translator(lang);
  const generic = t("Algo ha fallado. Inténtalo de nuevo en unos segundos.", "Something went wrong. Please try again in a few seconds.");
  if (!error) return { message: generic };
  const code = (error.code ?? "").toUpperCase();
  const status = error.status ?? undefined;

  if (code === NETWORK_ERROR_CODE || status === 0) {
    return { message: t("No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.", "We can't reach the server. Check your internet connection and try again.") };
  }
  const mailLimit = mailLimitMessage(code, action, lang);
  if (mailLimit) return { message: mailLimit };
  if (code === MAIL_SEND_FAILED) {
    return {
      message:
        t("No hemos podido enviarte el correo con el código. Inténtalo de nuevo en unos minutos; si tu cuenta tiene contraseña, puedes entrar con ella.", "We couldn't send you the email with the code. Try again in a few minutes; if your account has a password, you can sign in with it."),
    };
  }
  if (status === 429 || code === "TOO_MANY_REQUESTS") {
    if (action === "sendCode") {
      return { message: t("Has pedido varios códigos seguidos. Espera un minuto antes de pedir otro.", "You've requested several codes in a row. Wait a minute before requesting another.") };
    }
    return { message: t("Has hecho demasiados intentos seguidos. Espera un minuto y vuelve a probar.", "Too many attempts in a row. Wait a minute and try again.") };
  }

  switch (code) {
    case CODE_ERROR.invalid:
      return { message: t("El código no es correcto. Revísalo en el correo y vuelve a escribirlo.", "That code isn't right. Check the email and type it again."), field: "code" };
    case CODE_ERROR.expired:
      return { message: t("El código ha caducado: solo dura 10 minutos. Pide uno nuevo.", "The code has expired: it only lasts 10 minutes. Request a new one."), field: "code" };
    case CODE_ERROR.tooManyAttempts:
      return { message: t("Has fallado el código demasiadas veces. Pide uno nuevo para seguir.", "Too many wrong codes. Request a new one to continue."), field: "code" };
    case "FAILED_TO_CREATE_VERIFICATION":
      return { message: t("No hemos podido preparar tu código. Inténtalo de nuevo en unos segundos.", "We couldn't prepare your code. Try again in a few seconds.") };
    case "INVALID_EMAIL_OR_PASSWORD":
      return { message: t("El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo.", "The email or password isn't right. Check them and try again.") };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      // Al entrar con código solo ocurre si la cuenta se creó a la vez desde otra pestaña o dispositivo.
      if (action === "verifyCode") {
        return { message: t("Tu cuenta se acaba de crear desde otra pestaña o dispositivo. Pide un código nuevo para entrar.", "Your account has just been created from another tab or device. Request a new code to sign in.") };
      }
      return {
        message: t("Ya hay una cuenta con este correo. Entra con ella: con un código por correo o con tu contraseña.", "There's already an account with this email. Sign in to it with an email code or your password."),
        field: "email",
      };
    case "INVALID_EMAIL":
      return { message: t("Escribe un correo electrónico válido, por ejemplo nombre@correo.com.", "Enter a valid email address, for example name@email.com."), field: "email" };
    case "PASSWORD_TOO_SHORT":
      return { message: t("La contraseña debe tener al menos 8 caracteres.", "Your password must be at least 8 characters long."), field: passwordField(action) };
    case "PASSWORD_TOO_LONG":
      return { message: t("La contraseña es demasiado larga: usa como máximo 128 caracteres.", "Your password is too long: use 128 characters at most."), field: passwordField(action) };
    case "INVALID_PASSWORD":
      if (action === "deleteUser" || action === "changePassword") {
        return { message: t("La contraseña actual no es correcta.", "Your current password isn't right."), field: "currentPassword" };
      }
      return { message: t("La contraseña no es correcta.", "That password isn't right."), field: "password" };
    case "CREDENTIAL_ACCOUNT_NOT_FOUND":
      return {
        message: t("Tu cuenta no tiene contraseña: entras con un código por correo. Si quieres, crea una en Ajustes.", "Your account has no password: you sign in with an email code. You can create one in Settings."),
        field: action === "changePassword" || action === "deleteUser" ? "currentPassword" : undefined,
      };
    case "PASSWORD_ALREADY_SET":
      return { message: t("Tu cuenta ya tiene contraseña. Puedes cambiarla desde Seguridad.", "Your account already has a password. You can change it under Security.") };
    case "INVALID_TOKEN":
    case "TOKEN_EXPIRED":
      return {
        message: t("El enlace para restablecer la contraseña no es válido o ha caducado. Pide uno nuevo.", "The password reset link isn't valid or has expired. Request a new one."),
        field: "token",
      };
    case "EMAIL_NOT_VERIFIED":
      return { message: t("Antes de entrar tienes que confirmar tu correo. Revisa tu bandeja de entrada.", "You need to confirm your email before signing in. Check your inbox.") };
    case "SESSION_EXPIRED":
    case "SESSION_NOT_FRESH":
      return {
        message: t("Por seguridad, vuelve a iniciar sesión y repite la operación (tu sesión tiene más de un día).", "For security, sign in again and retry (your session is more than a day old)."),
      };
    case "UNAUTHORIZED":
      return { message: t("Tu sesión ha caducado. Vuelve a iniciar sesión.", "Your session has expired. Sign in again.") };
    case "USER_NOT_FOUND":
      return action === "signIn"
        ? { message: t("El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo.", "The email or password isn't right. Check them and try again.") }
        : { message: t("No encontramos tu cuenta. Vuelve a iniciar sesión.", "We can't find your account. Sign in again.") };
    case "FAILED_TO_CREATE_USER":
      return { message: t("No hemos podido crear la cuenta. Inténtalo de nuevo en unos minutos.", "We couldn't create the account. Try again in a few minutes.") };
    case "FAILED_TO_CREATE_SESSION":
      return { message: t("No hemos podido iniciar la sesión. Inténtalo de nuevo.", "We couldn't sign you in. Please try again.") };
    case "FAILED_TO_UPDATE_USER":
      return { message: t("No hemos podido guardar los cambios. Inténtalo de nuevo.", "We couldn't save the changes. Please try again.") };
    case "FAILED_TO_DELETE_USER":
      return { message: t("No hemos podido eliminar la cuenta. Inténtalo de nuevo; si persiste, escríbenos.", "We couldn't delete the account. Try again; if it keeps happening, write to us.") };
    case "RESET_PASSWORD_DISABLED":
      return { message: t("La recuperación de contraseña no está disponible ahora mismo.", "Password recovery isn't available right now.") };
    case "VALIDATION_ERROR":
    case "MISSING_FIELD":
      return { message: t("Revisa los datos del formulario: falta algo o no tiene el formato correcto.", "Check the form: something is missing or isn't in the right format.") };
    case "INVALID_ORIGIN":
    case "MISSING_OR_NULL_ORIGIN":
    case "CROSS_SITE_NAVIGATION_LOGIN_BLOCKED":
      return { message: t("Por seguridad hemos bloqueado la petición. Recarga la página e inténtalo de nuevo.", "We blocked this request for security reasons. Reload the page and try again.") };
    case "INVALID_CALLBACK_URL":
    case "INVALID_REDIRECT_URL":
    case "INVALID_ERROR_CALLBACK_URL":
    case "INVALID_NEW_USER_CALLBACK_URL":
      return { message: t("La dirección de retorno no es válida. Recarga la página e inténtalo de nuevo.", "The return address isn't valid. Reload the page and try again.") };
    case "PROVIDER_NOT_FOUND":
      return { message: t("Ese método de acceso no está disponible ahora mismo. Entra con tu correo.", "That sign-in method isn't available right now. Sign in with your email.") };
    case "FAILED_TO_UNLINK_LAST_ACCOUNT":
      return { message: t("No puedes quitar tu único método de acceso.", "You can't remove your only sign-in method.") };
  }

  // Un fallo del servidor al pedir el código casi siempre es el envío del correo (Brevo/SMTP).
  if (action === "sendCode" && status !== undefined && status >= 500) {
    return { message: t("No hemos podido enviar el código a tu correo. Inténtalo de nuevo en unos minutos.", "We couldn't send the code to your email. Try again in a few minutes.") };
  }
  if (status === 401) return { message: t("Tu sesión ha caducado. Vuelve a iniciar sesión.", "Your session has expired. Sign in again.") };
  if (status === 403) return { message: t("No tienes permiso para hacer esto.", "You don't have permission to do this.") };
  if (status !== undefined && status >= 500) {
    return { message: t("El servidor no está respondiendo bien. Inténtalo de nuevo en unos minutos.", "The server isn't responding properly. Try again in a few minutes.") };
  }
  return { message: generic };
}

/**
 * Mensaje para los códigos que better-auth añade como `?error=` al volver de Google o X
 * cuando algo falla (o los que devuelve el propio proveedor, como `access_denied`).
 */
export function oauthErrorMessage(code: string | null | undefined, lang: Lang = DEFAULT_LANG): string | null {
  const t = translator(lang);
  if (!code) return null;
  const normalized = code.trim().toLowerCase().replace(/\s+/g, "_");
  if (!normalized) return null;
  switch (normalized) {
    case "access_denied":
    case "user_cancelled_login":
    case "user_cancelled_authorize":
      return t("Has cancelado el acceso. Puedes intentarlo de nuevo o entrar con tu correo.", "You cancelled the sign-in. You can try again or sign in with your email.");
    case "email_not_found":
      return t("Ese proveedor no nos ha compartido tu correo electrónico. Prueba con otro método o regístrate con tu correo.", "That provider didn't share your email with us. Try another method or sign up with your email.");
    case "email_not_verified":
      return t("Tu correo no está verificado en ese proveedor. Verifícalo allí o entra con tu correo.", "Your email isn't verified with that provider. Verify it there or sign in with your email.");
    case "account_not_linked":
    case "unable_to_link_account":
    case "email_does_not_match":
    case "account_already_linked_to_different_user":
    case "linked_account_already_exists":
      return t("Ya existe una cuenta con ese correo. Entra con tu correo; después podrás usar los dos métodos.", "There's already an account with that email. Sign in with your email; after that you can use both methods.");
    case "signup_disabled":
      return t("Ahora mismo no se pueden crear cuentas nuevas con ese método.", "New accounts can't be created with that method right now.");
    case "state_mismatch":
    case "state_not_found":
    case "state_invalid":
    case "state_security_mismatch":
    case "please_restart_the_process":
    case "invalid_code":
    case "no_code":
    case "invalid_callback_request":
    case "nonce_binding_missing":
      return t("El inicio de sesión ha caducado o se ha interrumpido. Vuelve a intentarlo.", "The sign-in expired or was interrupted. Please try again.");
    case "oauth_provider_not_found":
    case "issuer_missing":
    case "issuer_mismatch":
    case "unable_to_get_user_info":
      return t("No hemos podido conectar con el proveedor. Inténtalo de nuevo o entra con tu correo.", "We couldn't connect to the provider. Try again or sign in with your email.");
    default:
      return t("No hemos podido completar el inicio de sesión. Inténtalo de nuevo o entra con tu correo.", "We couldn't complete the sign-in. Try again or sign in with your email.");
  }
}

/** Mensaje para `?error=` en /restablecer (better-auth redirige con `INVALID_TOKEN`). */
export function resetLinkErrorMessage(code: string | null | undefined, lang: Lang = DEFAULT_LANG): string | null {
  const t = translator(lang);
  if (!code) return null;
  return t("El enlace para restablecer la contraseña no es válido o ha caducado. Pide uno nuevo: solo dura 1 hora.", "The password reset link isn't valid or has expired. Request a new one: it only lasts 1 hour.");
}

/**
 * Ejecuta una llamada del cliente de better-auth y normaliza el resultado.
 * Si `fetch` lanza (sin red), devuelve un error de red en lugar de propagar la excepción.
 */
export async function callAuth<T>(
  fn: () => Promise<{ data: T | null; error: AuthErrorLike | null }>,
): Promise<{ data: T | null; error: AuthErrorLike | null }> {
  try {
    const result = await fn();
    return { data: result.data ?? null, error: result.error ?? null };
  } catch {
    return { data: null, error: NETWORK_ERROR };
  }
}

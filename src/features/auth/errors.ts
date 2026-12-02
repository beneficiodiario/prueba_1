/**
 * Traducción de los errores de better-auth 1.7 a mensajes en español.
 * Nunca se muestra al usuario el texto original en inglés.
 */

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
 * Topes de envío de correo de ControlDiario (ver `reserveMailSend` en el servidor):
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

function mailLimitMessage(code: string, action?: AuthAction): string | null {
  const forgot = action === "forgot";
  switch (code) {
    case MAIL_LIMIT_CODES.recipient:
      return forgot
        ? "Has pedido demasiados correos para esta dirección. Espera unos minutos e inténtalo de nuevo."
        : "Has pedido demasiados códigos para este correo. Espera unos minutos e inténtalo de nuevo.";
    case MAIL_LIMIT_CODES.recipientDay:
      return forgot
        ? "Hoy ya has pedido demasiados correos para esta dirección. Inténtalo de nuevo mañana."
        : "Hoy ya has pedido demasiados códigos para este correo. Entra con tu contraseña o inténtalo mañana.";
    case MAIL_LIMIT_CODES.ip:
      return forgot
        ? "Desde esta conexión ya se han pedido demasiados correos hoy. Inténtalo de nuevo mañana o desde otra red."
        : "Desde esta conexión ya se han pedido demasiados códigos hoy. Entra con tu contraseña, o inténtalo mañana o desde otra red.";
    case MAIL_LIMIT_CODES.daily:
      return forgot
        ? "Hoy ya no podemos enviar más correos. Inténtalo de nuevo mañana."
        : "Hoy ya no podemos enviar más correos. Entra con tu contraseña o inténtalo mañana.";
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

const GENERIC = "Algo ha fallado. Inténtalo de nuevo en unos segundos.";

const PASSWORD_TOO_SHORT = "La contraseña debe tener al menos 8 caracteres.";
const PASSWORD_TOO_LONG = "La contraseña es demasiado larga: usa como máximo 128 caracteres.";

function passwordField(action?: AuthAction): AuthErrorField {
  return action === "changePassword" || action === "reset" || action === "setPassword" ? "newPassword" : "password";
}

/** Convierte un error de better-auth (o un fallo de red) en un mensaje claro en español. */
export function authErrorMessage(error: AuthErrorLike | null | undefined, action?: AuthAction): AuthErrorInfo {
  if (!error) return { message: GENERIC };
  const code = (error.code ?? "").toUpperCase();
  const status = error.status ?? undefined;

  if (code === NETWORK_ERROR_CODE || status === 0) {
    return { message: "No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo." };
  }
  const mailLimit = mailLimitMessage(code, action);
  if (mailLimit) return { message: mailLimit };
  if (code === MAIL_SEND_FAILED) {
    return {
      message:
        "No hemos podido enviarte el correo con el código. Inténtalo de nuevo en unos minutos; si tu cuenta tiene contraseña, puedes entrar con ella.",
    };
  }
  if (status === 429 || code === "TOO_MANY_REQUESTS") {
    if (action === "sendCode") {
      return { message: "Has pedido varios códigos seguidos. Espera un minuto antes de pedir otro." };
    }
    return { message: "Has hecho demasiados intentos seguidos. Espera un minuto y vuelve a probar." };
  }

  switch (code) {
    case CODE_ERROR.invalid:
      return { message: "El código no es correcto. Revísalo en el correo y vuelve a escribirlo.", field: "code" };
    case CODE_ERROR.expired:
      return { message: "El código ha caducado: solo dura 10 minutos. Pide uno nuevo.", field: "code" };
    case CODE_ERROR.tooManyAttempts:
      return { message: "Has fallado el código demasiadas veces. Pide uno nuevo para seguir.", field: "code" };
    case "FAILED_TO_CREATE_VERIFICATION":
      return { message: "No hemos podido preparar tu código. Inténtalo de nuevo en unos segundos." };
    case "INVALID_EMAIL_OR_PASSWORD":
      return { message: "El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo." };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      // Al entrar con código solo ocurre si la cuenta se creó a la vez desde otra pestaña o dispositivo.
      if (action === "verifyCode") {
        return { message: "Tu cuenta se acaba de crear desde otra pestaña o dispositivo. Pide un código nuevo para entrar." };
      }
      return {
        message: "Ya hay una cuenta con este correo. Entra con ella: con un código por correo o con tu contraseña.",
        field: "email",
      };
    case "INVALID_EMAIL":
      return { message: "Escribe un correo electrónico válido, por ejemplo nombre@correo.com.", field: "email" };
    case "PASSWORD_TOO_SHORT":
      return { message: PASSWORD_TOO_SHORT, field: passwordField(action) };
    case "PASSWORD_TOO_LONG":
      return { message: PASSWORD_TOO_LONG, field: passwordField(action) };
    case "INVALID_PASSWORD":
      if (action === "deleteUser" || action === "changePassword") {
        return { message: "La contraseña actual no es correcta.", field: "currentPassword" };
      }
      return { message: "La contraseña no es correcta.", field: "password" };
    case "CREDENTIAL_ACCOUNT_NOT_FOUND":
      return {
        message: "Tu cuenta no tiene contraseña: entras con un código por correo. Si quieres, crea una en Ajustes.",
        field: action === "changePassword" || action === "deleteUser" ? "currentPassword" : undefined,
      };
    case "PASSWORD_ALREADY_SET":
      return { message: "Tu cuenta ya tiene contraseña. Puedes cambiarla desde Seguridad." };
    case "INVALID_TOKEN":
    case "TOKEN_EXPIRED":
      return {
        message: "El enlace para restablecer la contraseña no es válido o ha caducado. Pide uno nuevo.",
        field: "token",
      };
    case "EMAIL_NOT_VERIFIED":
      return { message: "Antes de entrar tienes que confirmar tu correo. Revisa tu bandeja de entrada." };
    case "SESSION_EXPIRED":
    case "SESSION_NOT_FRESH":
      return {
        message: "Por seguridad, vuelve a iniciar sesión y repite la operación (tu sesión tiene más de un día).",
      };
    case "UNAUTHORIZED":
      return { message: "Tu sesión ha caducado. Vuelve a iniciar sesión." };
    case "USER_NOT_FOUND":
      return action === "signIn"
        ? { message: "El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo." }
        : { message: "No encontramos tu cuenta. Vuelve a iniciar sesión." };
    case "FAILED_TO_CREATE_USER":
      return { message: "No hemos podido crear la cuenta. Inténtalo de nuevo en unos minutos." };
    case "FAILED_TO_CREATE_SESSION":
      return { message: "No hemos podido iniciar la sesión. Inténtalo de nuevo." };
    case "FAILED_TO_UPDATE_USER":
      return { message: "No hemos podido guardar los cambios. Inténtalo de nuevo." };
    case "FAILED_TO_DELETE_USER":
      return { message: "No hemos podido eliminar la cuenta. Inténtalo de nuevo; si persiste, escríbenos." };
    case "RESET_PASSWORD_DISABLED":
      return { message: "La recuperación de contraseña no está disponible ahora mismo." };
    case "VALIDATION_ERROR":
    case "MISSING_FIELD":
      return { message: "Revisa los datos del formulario: falta algo o no tiene el formato correcto." };
    case "INVALID_ORIGIN":
    case "MISSING_OR_NULL_ORIGIN":
    case "CROSS_SITE_NAVIGATION_LOGIN_BLOCKED":
      return { message: "Por seguridad hemos bloqueado la petición. Recarga la página e inténtalo de nuevo." };
    case "INVALID_CALLBACK_URL":
    case "INVALID_REDIRECT_URL":
    case "INVALID_ERROR_CALLBACK_URL":
    case "INVALID_NEW_USER_CALLBACK_URL":
      return { message: "La dirección de retorno no es válida. Recarga la página e inténtalo de nuevo." };
    case "PROVIDER_NOT_FOUND":
      return { message: "Ese método de acceso no está disponible ahora mismo. Entra con tu correo." };
    case "FAILED_TO_UNLINK_LAST_ACCOUNT":
      return { message: "No puedes quitar tu único método de acceso." };
  }

  // Un fallo del servidor al pedir el código casi siempre es el envío del correo (Brevo/SMTP).
  if (action === "sendCode" && status !== undefined && status >= 500) {
    return { message: "No hemos podido enviar el código a tu correo. Inténtalo de nuevo en unos minutos." };
  }
  if (status === 401) return { message: "Tu sesión ha caducado. Vuelve a iniciar sesión." };
  if (status === 403) return { message: "No tienes permiso para hacer esto." };
  if (status !== undefined && status >= 500) {
    return { message: "El servidor no está respondiendo bien. Inténtalo de nuevo en unos minutos." };
  }
  return { message: GENERIC };
}

/**
 * Mensaje para los códigos que better-auth añade como `?error=` al volver de Google o X
 * cuando algo falla (o los que devuelve el propio proveedor, como `access_denied`).
 */
export function oauthErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  const normalized = code.trim().toLowerCase().replace(/\s+/g, "_");
  if (!normalized) return null;
  switch (normalized) {
    case "access_denied":
    case "user_cancelled_login":
    case "user_cancelled_authorize":
      return "Has cancelado el acceso. Puedes intentarlo de nuevo o entrar con tu correo.";
    case "email_not_found":
      return "Ese proveedor no nos ha compartido tu correo electrónico. Prueba con otro método o regístrate con tu correo.";
    case "email_not_verified":
      return "Tu correo no está verificado en ese proveedor. Verifícalo allí o entra con tu correo.";
    case "account_not_linked":
    case "unable_to_link_account":
    case "email_does_not_match":
    case "account_already_linked_to_different_user":
    case "linked_account_already_exists":
      return "Ya existe una cuenta con ese correo. Entra con tu correo; después podrás usar los dos métodos.";
    case "signup_disabled":
      return "Ahora mismo no se pueden crear cuentas nuevas con ese método.";
    case "state_mismatch":
    case "state_not_found":
    case "state_invalid":
    case "state_security_mismatch":
    case "please_restart_the_process":
    case "invalid_code":
    case "no_code":
    case "invalid_callback_request":
    case "nonce_binding_missing":
      return "El inicio de sesión ha caducado o se ha interrumpido. Vuelve a intentarlo.";
    case "oauth_provider_not_found":
    case "issuer_missing":
    case "issuer_mismatch":
    case "unable_to_get_user_info":
      return "No hemos podido conectar con el proveedor. Inténtalo de nuevo o entra con tu correo.";
    default:
      return "No hemos podido completar el inicio de sesión. Inténtalo de nuevo o entra con tu correo.";
  }
}

/** Mensaje para `?error=` en /restablecer (better-auth redirige con `INVALID_TOKEN`). */
export function resetLinkErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  return "El enlace para restablecer la contraseña no es válido o ha caducado. Pide uno nuevo: solo dura 1 hora.";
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

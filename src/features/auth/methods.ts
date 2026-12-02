/**
 * Qué métodos de acceso se muestran según la configuración del servidor.
 * Función pura: la página del servidor la llama con las variables de entorno y pasa
 * el resultado (booleanos simples) a los componentes de cliente.
 */

export interface SignInConfig {
  /** Hay un transporte de correo real (Brevo o SMTP). */
  mailConfigured: boolean;
  /** Modo demo: los correos se guardan para leer el código en pantalla (nunca en producción). */
  demoOutbox: boolean;
  /** Claves de Google configuradas. */
  google: boolean;
  /** Claves de X configuradas. */
  x: boolean;
}

export interface SignInMethods {
  /** Acceso con código de 6 cifras por correo. */
  code: boolean;
  /** Mostrar el panel "Modo demo" con el botón "Ver mi código". */
  demo: boolean;
  /** Método principal de la pantalla. */
  primary: "code" | "password";
  google: boolean;
  x: boolean;
  /**
   * Restablecer la contraseña con un enlace por correo:
   * - "email": funciona (correo real);
   * - "demo": el enlace no se envía, aparece en la consola del servidor;
   * - "unavailable": sin correo, no hay forma de recibir el enlace.
   */
  passwordReset: "email" | "demo" | "unavailable";
}

export function decideSignInMethods(config: SignInConfig): SignInMethods {
  const code = config.mailConfigured || config.demoOutbox;
  // En modo demo el correo no sale aunque haya transporte "log": el panel solo tiene sentido sin correo real.
  const demo = config.demoOutbox && !config.mailConfigured;
  return {
    code,
    demo,
    primary: code ? "code" : "password",
    google: config.google,
    x: config.x,
    passwordReset: config.mailConfigured ? "email" : config.demoOutbox ? "demo" : "unavailable",
  };
}

/** ¿Hay algún botón de proveedor externo que pintar? */
export function hasSocialProvider(methods: Pick<SignInMethods, "google" | "x">): boolean {
  return methods.google || methods.x;
}

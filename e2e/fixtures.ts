/**
 * Datos de prueba para las pruebas de extremo a extremo y la verificación manual
 * en local. Son cuentas ficticias que solo existen en bases de datos de desarrollo.
 */
export const demoUser = {
  name: "Ana Prueba",
  email: "ana.prueba@caudal.test",
  password: "caudal-demo-2026",
} as const;

/** Cuenta que puede enviar avisos a todo el mundo (PUSH_ADMIN_EMAILS en playwright.config.ts). */
export const PUSH_ADMIN_EMAIL = "avisos.admin@caudal.test";

/** Usuario nuevo y único por ejecución (evita choques entre pruebas). */
export function freshUser(tag: string = "e2e") {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return {
    name: "Persona de prueba",
    email: `${tag}.${id}@caudal.test`,
    password: `clave-${id}-Segura1`,
  };
}

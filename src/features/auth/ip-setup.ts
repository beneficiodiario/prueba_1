/**
 * Aviso al arrancar sobre la IP del cliente (la usan los límites de intentos por IP).
 *
 * En Vercel se usa su cabecera propia, que el cliente no puede falsificar. Fuera de Vercel,
 * sin TRUSTED_PROXIES ni IP_ADDRESS_HEADERS, better-auth solo puede fiarse de una
 * X-Forwarded-For de un único valor: si llega directa del cliente, cualquiera la cambia y
 * esquiva el límite; si un proxy añade la suya ("cliente, proxy"), no sabe cuál es el
 * cliente y todo el mundo comparte el mismo contador. No impide arrancar: solo avisa.
 */
export function clientIpSetupWarning(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.NODE_ENV !== "production") return null;
  if (env.VERCEL?.trim() || env.VERCEL_ENV?.trim()) return null;
  if (env.TRUSTED_PROXIES?.trim() || env.IP_ADDRESS_HEADERS?.trim()) return null;
  return (
    "[acceso] AVISO: fuera de Vercel no se sabe de qué cabecera fiarse para la IP de cada visitante, " +
    "así que los límites de intentos no pueden distinguir a unas personas de otras (se pueden esquivar, " +
    "o todo el mundo comparte el mismo límite). Define TRUSTED_PROXIES con las IP o rangos de tu proxy " +
    "(p. ej. 10.0.0.0/8) o IP_ADDRESS_HEADERS con la cabecera que fija tu proxy (p. ej. cf-connecting-ip)."
  );
}

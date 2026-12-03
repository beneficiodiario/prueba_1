/**
 * IP del visitante para los límites de uso, con el mismo criterio que el acceso
 * (`authIpAddressOptions` en src/lib/auth.ts):
 *  - `IP_ADDRESS_HEADERS` (cabeceras que fija tu proxy) si está definida;
 *  - en Vercel, su cabecera propia `x-vercel-forwarded-for` (el cliente no puede falsificarla)
 *    y después `x-real-ip`;
 *  - fuera de Vercel sin configurar (desarrollo), `x-forwarded-for` y `x-real-ip` (el arranque
 *    ya avisa de que así no es fiable, ver `clientIpSetupWarning`).
 * Solo se usa para contar; nunca se guarda junto a datos de nadie. Módulo puro (vale en el proxy).
 */
export function clientIpFrom(headers: Headers, env: NodeJS.ProcessEnv = process.env): string {
  const configured = (env.IP_ADDRESS_HEADERS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const names =
    configured.length > 0
      ? configured
      : env.VERCEL
        ? ["x-vercel-forwarded-for", "x-real-ip"]
        : ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"];
  for (const name of names) {
    const value = headers.get(name)?.split(",")[0]?.trim();
    if (value) return value.slice(0, 64);
  }
  return "desconocida";
}

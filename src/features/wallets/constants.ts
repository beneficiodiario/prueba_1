/** Una wallet leída hace más de esto se vuelve a leer al abrir la pantalla. */
export const STALE_MS = 10 * 60_000;

export function shortAddress(address: string): string {
  return address.length <= 14 ? address : `${address.slice(0, 6)}…${address.slice(-6)}`;
}

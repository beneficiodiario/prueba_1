import "server-only";

/** La lectura de tickets con IA solo existe si el servidor tiene clave de Anthropic. */
export function isAiOcrAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

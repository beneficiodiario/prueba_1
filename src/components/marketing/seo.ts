import { routes } from "@/lib/site";

/** Zonas privadas o internas que ningún rastreador debe recorrer. `/app` cubre también `/app/…`, menos las pantallas con resumen público (`robots.ts`). */
export const PRIVATE_PATHS = [routes.app, "/api/", "/dev/"] as const;

/**
 * Rastreadores de IA admitidos de forma explícita en las páginas públicas
 * (búsqueda, respuestas y entrenamiento), con las mismas exclusiones privadas.
 */
export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Amazonbot",
  "Bytespider",
  "CCBot",
  "meta-externalagent",
  "DuckAssistBot",
  "MistralAI-User",
] as const;

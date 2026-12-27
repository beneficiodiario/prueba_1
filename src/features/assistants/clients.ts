/** Qué se puede saber de un programa que pide acceso, a partir de su dirección de retorno. */

/** Adónde manda los datos un programa. */
export type AssistantKind =
  /** El dominio de un asistente conocido. */
  | "known"
  /** Un programa del propio ordenador: cualquiera puede decir que es otro. */
  | "local"
  /** Cualquier otro sitio. */
  | "unknown";

const MAX_NAME = 60;
const LOCALHOST = "localhost";
const LOOPBACK = new Set([LOCALHOST, "127.0.0.1", "[::1]"]);

export interface KnownAssistant {
  product: string;
  /** Empresa que recibe lo que consulte. */
  company: string;
}

const CLAUDE: KnownAssistant = { product: "Claude", company: "Anthropic" };
const KNOWN = new Map<string, KnownAssistant>([
  ["claude.ai", CLAUDE],
  ["claude.com", CLAUDE],
  ["chatgpt.com", { product: "ChatGPT", company: "OpenAI" }],
]);

/** El asistente que hay detrás de un dominio, si es de los conocidos. */
export const knownAssistant = (host: string): KnownAssistant | null => KNOWN.get(host) ?? null;

/** Esquemas que el navegador ejecuta o abre como contenido en vez de volver a un programa. */
const UNSAFE_PROTOCOLS = new Set(["javascript:", "data:", "vbscript:", "file:", "blob:", "about:", "view-source:"]);

/** ¿Se puede mandar el navegador a esta dirección de retorno? Sin cifrar solo vale el propio ordenador. */
export function isSafeRedirect(redirectUri: string): boolean {
  const url = URL.parse(redirectUri);
  if (!url || UNSAFE_PROTOCOLS.has(url.protocol) || url.username || url.password) return false;
  return url.protocol !== "http:" || LOOPBACK.has(url.hostname);
}

/** Dominio al que vuelve un programa. "localhost" si está en el propio ordenador y "cursor:" si abre una aplicación. */
export function hostOf(redirectUri: string): string {
  const url = new URL(redirectUri);
  if (LOOPBACK.has(url.hostname)) return LOCALHOST;
  return url.protocol === "https:" ? url.host : url.protocol;
}

export function kindOf(host: string): AssistantKind {
  if (host === LOCALHOST || host.endsWith(":")) return "local";
  return KNOWN.has(host) ? "known" : "unknown";
}

/** Nombre que dice tener un programa, sin saltos de línea ni caracteres invisibles que alteren el texto de alrededor. */
export function cleanName(name: string | null | undefined, fallback: string): string {
  const clean = (name ?? "").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();
  return clean ? Array.from(clean).slice(0, MAX_NAME).join("") : fallback;
}

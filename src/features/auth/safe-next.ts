import { routes } from "@/lib/site";

const ORIGIN = "http://controldiario.invalid";
const MAX_LENGTH = 2048;
// Espacios, tabuladores, saltos de línea y otros caracteres de control: el parser de URL
// elimina algunos (p. ej. "/\t/evil.com" → "//evil.com"), así que se rechazan de entrada.
const FORBIDDEN_CHARS = new RegExp(
  "[\u0000-\u0020\u007F-\u009F\u00A0\u1680\u2000-\u200F\u2028\u2029\u202F\u205F\u3000\uFEFF]",
);

/** La zona privada y los perfiles públicos: quien crea su cuenta para ver uno vuelve a él. */
function isAllowed(pathname: string): boolean {
  return pathname === routes.app || pathname.startsWith(`${routes.app}/`) || pathname.startsWith("/u/");
}

/** Decodifica hasta `rounds` veces (para detectar variantes doble o triplemente codificadas). */
function decodeVariants(value: string, rounds = 3): string[] | null {
  const variants = [value];
  let current = value;
  for (let i = 0; i < rounds; i += 1) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return null; // secuencia % mal formada: no es un destino legítimo
    }
    if (next === current) break;
    variants.push(next);
    current = next;
  }
  return variants;
}

function looksHostile(variant: string): boolean {
  if (FORBIDDEN_CHARS.test(variant)) return true;
  if (variant.includes("\\")) return true;
  if (!variant.startsWith("/")) return true;
  if (variant.startsWith("//")) return true;
  return false;
}

/**
 * Destino seguro tras iniciar sesión a partir de `?next=`.
 * Solo acepta rutas relativas del mismo origen dentro de `/app` (p. ej. "/app/movimientos?nuevo=gasto")
 * o de un perfil público ("/u/ana").
 * Cualquier otra cosa (URL absoluta, "//evil.com", "/\\evil.com", "javascript:", variantes
 * codificadas, otras rutas o las que escapan con "..") devuelve `routes.app`.
 */
export function safeNextPath(input: unknown): string {
  if (typeof input !== "string") return routes.app;
  const raw = input;
  if (raw.length === 0 || raw.length > MAX_LENGTH) return routes.app;

  if (looksHostile(raw)) return routes.app;
  // Las variantes decodificadas se comprueban en la parte de ruta (antes de "?" o "#"):
  // ahí es donde "%2F%2F" o "%5C" podrían acabar interpretándose como otro origen.
  const rawPath = raw.split(/[?#]/, 1)[0];
  const variants = decodeVariants(rawPath);
  if (!variants || variants.some(looksHostile)) return routes.app;

  let url: URL;
  try {
    url = new URL(raw, ORIGIN);
  } catch {
    return routes.app;
  }
  if (url.origin !== ORIGIN) return routes.app;
  if (url.username || url.password) return routes.app;

  // El pathname ya viene normalizado ("/app/../x" → "/x", "%2e%2e" incluido).
  // Y cada variante decodificada, vuelta a normalizar, debe seguir en un sitio permitido
  // ("/app/..%2Fadmin" → "/app/../admin" → "/admin" se rechaza).
  const pathnameVariants = decodeVariants(url.pathname);
  if (!pathnameVariants || pathnameVariants.some(looksHostile)) return routes.app;
  for (const variant of pathnameVariants) {
    let normalized: string;
    try {
      normalized = new URL(variant, ORIGIN).pathname;
    } catch {
      return routes.app;
    }
    if (!isAllowed(variant) || !isAllowed(normalized)) return routes.app;
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

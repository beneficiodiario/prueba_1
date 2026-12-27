import { handleMetadata } from "@/features/assistants/oauth";

/** Qué servidor MCP hay en este dominio y quién lo autoriza (RFC 9728). */
export function GET(request: Request): Promise<Response> {
  return handleMetadata(request, "/.well-known/oauth-protected-resource");
}

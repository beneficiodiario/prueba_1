import { handleMetadata } from "@/features/assistants/oauth";

/** Dónde se autoriza a los asistentes (RFC 8414). */
export function GET(request: Request): Promise<Response> {
  return handleMetadata(request, "/.well-known/oauth-authorization-server");
}

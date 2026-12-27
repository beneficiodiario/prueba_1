import { handleTokenRequest } from "@/features/assistants/oauth";

/** Canje del código de autorización y renovación de los tokens de un asistente. */
export function POST(request: Request): Promise<Response> {
  return handleTokenRequest(request, "/oauth2/token");
}

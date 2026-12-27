import { handleTokenRequest } from "@/features/assistants/oauth";

/** El propio asistente renuncia a su token (RFC 7009). La persona lo retira desde `/app/asistentes`. */
export function POST(request: Request): Promise<Response> {
  return handleTokenRequest(request, "/oauth2/revoke");
}

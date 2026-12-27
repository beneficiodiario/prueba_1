import { handleMetadata } from "@/features/assistants/oauth";

/** Lo mismo, en la dirección que corresponde a `/mcp`. */
export function GET(request: Request): Promise<Response> {
  return handleMetadata(request, "/.well-known/oauth-protected-resource/mcp");
}

import { handleMcp } from "@/features/assistants/mcp";

/** Servidor MCP: la dirección que se pega en Claude, ChatGPT u otro asistente. */
export const maxDuration = 60;

export const GET = handleMcp;
export const POST = handleMcp;
export const DELETE = handleMcp;

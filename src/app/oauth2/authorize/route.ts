import { handleAuthorize } from "@/features/assistants/oauth";

/** Un asistente pide acceso: se comprueba quién es y se pregunta a la persona. */
export const GET = handleAuthorize;

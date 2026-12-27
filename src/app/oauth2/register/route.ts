import { handleRegister } from "@/features/assistants/oauth";

/** Alta de un asistente que no publica su ficha (RFC 7591). No da acceso a nada: falta que la persona lo acepte. */
export const POST = handleRegister;

/** Permiso que la persona da a un asistente (ChatGPT, Claude…) para leer o apuntar en su cuenta. */
export interface AssistantGrant {
  id: string;
  userId: string;
  name: string;
  scopes: string[];
  createdAt: number;
}

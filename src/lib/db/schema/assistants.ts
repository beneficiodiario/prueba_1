/**
 * Permiso que la persona da a un asistente (ChatGPT, Claude…) para leer o apuntar en su cuenta.
 * Una fila por programa. Los tokens viven aparte y solo como hash (`src/features/assistants/oauth-store.ts`):
 * cada uno apunta a su permiso, así que al borrar esta fila dejan de valer todos.
 */
export interface AssistantGrant {
  id: string;
  userId: string;
  /** Nombre que dice tener el programa. Lo elige él: se enseña siempre junto a `host`. */
  name: string;
  /** Identificador OAuth del programa. */
  clientId: string;
  /** Adónde se envían los datos: el dominio de su dirección de retorno, o "localhost" si está en el propio ordenador. */
  host: string;
  /** Permisos marcados (`ASSISTANT_SCOPES`). */
  scopes: string[];
  createdAt: number;
  /** Última consulta o apunte, con unos minutos de margen. */
  lastUsedAt: number | null;
  /** Sin uso hasta esta fecha, la conexión caduca sola. Se aplaza cada vez que se renueva. */
  expiresAt: number;
}

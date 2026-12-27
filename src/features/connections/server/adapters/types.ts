import type { Reading } from "../../model";

export type Secrets = Record<string, string>;

/** Una parte de la lectura. `cursor` dice por dónde seguir; null si ya está todo. */
export interface Page extends Reading {
  cursor: string | null;
}

/** Cómo se lee cada proveedor. Todo lanza `ConnectionError` con el motivo. */
export interface Adapter {
  /** Comprueba que la clave vale y, si el proveedor lo dice, que no permite operar. */
  check(secrets: Secrets): Promise<void>;
  /**
   * Lee la primera parte (`cursor` null) o la siguiente. `since`: día desde el que hace falta el historial; antes ya se
   * leyó. Null la primera vez, para traerlo todo.
   */
  next(secrets: Secrets, cursor: string | null, since: string | null): Promise<Page>;
}

/** Conexión de solo lectura con un bróker o un exchange. Sus claves se guardan cifradas y nunca vuelven al navegador. */
export interface Connection {
  id: string;
  userId: string;
  provider: string;
  createdAt: number;
  updatedAt: number;
}

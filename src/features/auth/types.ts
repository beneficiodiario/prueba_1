/** Botones de proveedores externos: solo se pintan los que tienen claves configuradas. */
export interface SocialProviders {
  google: boolean;
  x: boolean;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

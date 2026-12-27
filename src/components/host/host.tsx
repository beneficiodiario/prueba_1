"use client";

import { createContext, useContext } from "react";
import type { downloadFile } from "@/lib/download";
import type { ActionResult } from "@/lib/result";

/**
 * Las pantallas de la aplicación también se enseñan fuera de ella, con datos que solo viven en la
 * página (`src/features/demo`). Quien las aloja así pone un `AppHost`: resuelve él los enlaces, las
 * acciones y las lecturas, y nada llega al servidor. Sin él —en la aplicación— todo es lo de siempre.
 *
 * Por eso las pantallas usan `Link`, `useRouter`, `useAction`, `useReader` y `useDownload` de esta carpeta.
 */

export type ServerAction<Args extends unknown[], T> = (...args: Args) => Promise<ActionResult<T>>;

export interface AppHost {
  pathname: string;
  /** Query de la pantalla, sin "?". */
  search: string;
  /** ¿Es una dirección de la aplicación? Las demás siguen su curso normal. */
  owns(to: string): boolean;
  /** Dirección que lleva el enlace en la página. */
  href(to: string): string;
  /** ¿La tiene? Los menús no enseñan las que no. */
  supports(to: string): boolean;
  /** Va a esa pantalla o, si no la tiene, lo dice. */
  navigate(to: string, options: { replace: boolean; scroll: boolean }): void;
  /** Lo que se ejecuta en lugar de esa acción del servidor. Nunca es la propia acción. */
  action<Args extends unknown[], T>(action: ServerAction<Args, T>): ServerAction<Args, T>;
  /** ¿Sabe hacerla? Si no, lo dice: se pregunta antes de abrir un formulario que no se podría guardar. */
  allows(action: object): boolean;
  /** Lo que respondería esa dirección de `/api`. */
  read(url: string): Promise<unknown>;
  /** Por qué no se puede hacer algo aquí. */
  unavailable: string;
}

const HostContext = createContext<AppHost | null>(null);

export const HostProvider = HostContext.Provider;

/** Quien aloja la pantalla, o null en la aplicación. */
export const useHost = (): AppHost | null => useContext(HostContext);

/** La acción del servidor o, si alguien aloja la pantalla, lo que haga en su lugar. */
export function useAction<Args extends unknown[], T>(action: ServerAction<Args, T>): ServerAction<Args, T> {
  const host = useHost();
  return host ? host.action(action) : action;
}

/** `allows(accion)`: siempre sí en la aplicación. Si es que no, ya se ha avisado. */
export function useAllows(): (action: object) => boolean {
  const host = useHost();
  return (action) => !host || host.allows(action);
}

/** Lector de JSON para `useSWR`: el de la aplicación o el de quien aloja la pantalla. */
export function useReader(read: <T>(url: string) => Promise<T>): <T>(url: string) => Promise<T> {
  const host = useHost();
  return host ? <T,>(url: string) => host.read(url) as Promise<T> : read;
}

/** Descarga de un fichero de `/api`: la de la aplicación o, si alguien aloja la pantalla, por qué ahí no se puede. */
export function useDownload(download: typeof downloadFile): typeof downloadFile {
  const host = useHost();
  return host ? async () => host.unavailable : download;
}

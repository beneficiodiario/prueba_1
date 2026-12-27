"use client";

import { useCallback, useMemo } from "react";
import { usePathname as useNextPathname, useRouter as useNextRouter, useSearchParams as useNextSearchParams } from "next/navigation";
import { useHost } from "./host";

/** Los de `next/navigation`, salvo que alguien aloje la pantalla (ver `host.tsx`). */

export interface AppRouter {
  push(href: string, options?: { scroll?: boolean }): void;
  replace(href: string, options?: { scroll?: boolean }): void;
  /** Vuelve a pedir los datos. Quien aloja la pantalla los pinta al cambiar: no hace nada. */
  refresh(): void;
}

export function useRouter(): AppRouter {
  const host = useHost();
  const router = useNextRouter();
  return useMemo(
    () =>
      host
        ? {
            push: (href, options) => host.navigate(href, { replace: false, scroll: options?.scroll ?? true }),
            replace: (href, options) => host.navigate(href, { replace: true, scroll: options?.scroll ?? true }),
            refresh: () => {},
          }
        : router,
    [host, router],
  );
}

export function usePathname(): string {
  const host = useHost();
  const pathname = useNextPathname();
  return host ? host.pathname : pathname;
}

export function useSearchParams(): URLSearchParams {
  const host = useHost();
  const params = useNextSearchParams();
  return useMemo(() => (host ? new URLSearchParams(host.search) : params), [host, params]);
}

/** Cambia la dirección sin volver a pedir la pantalla. */
export function useReplaceUrl(): (href: string) => void {
  const host = useHost();
  return useCallback((href) => (host ? host.navigate(href, { replace: true, scroll: false }) : window.history.replaceState(null, "", href)), [host]);
}

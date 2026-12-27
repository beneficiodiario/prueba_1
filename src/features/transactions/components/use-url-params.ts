"use client";

import { useCallback, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "@/components/host/navigation";

export type ParamChanges = Record<string, string | null | undefined>;

/**
 * Lee y modifica la query de la URL con `router.replace` (sin saltar arriba) dentro de una
 * transición, para que la pantalla siga respondiendo mientras llegan los datos nuevos.
 * Cualquier cambio de filtro vuelve a la primera página salvo que se indique `pagina`.
 */
export function useUrlParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const hrefWith = useCallback(
    (changes: ParamChanges) => {
      const next = new URLSearchParams(searchParams.toString());
      if (!("pagina" in changes)) next.delete("pagina");
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === undefined || value === "") next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      return qs ? `${pathname}?${qs}` : pathname;
    },
    [pathname, searchParams],
  );

  const update = useCallback(
    (changes: ParamChanges) => {
      const href = hrefWith(changes);
      startTransition(() => router.replace(href, { scroll: false }));
    },
    [hrefWith, router],
  );

  return { searchParams, update, hrefWith, isPending };
}

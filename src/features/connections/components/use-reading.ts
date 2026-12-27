"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { toast } from "@/components/ui";
import { readConnectionAction } from "../actions";
import type { ConnectionView } from "../types";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lo leído hasta ahora de cada conexión que se está leyendo. */
type Progress = Record<string, number>;

/**
 * Encadena los pasos de cada lectura mientras la pantalla está abierta. Si se cierra a medias no se pierde nada: al volver
 * sigue por donde iba.
 */
export function useReading(connections: readonly ConnectionView[]): { progress: Progress; read: (id: string) => void } {
  const { t } = useI18n();
  const unfinished = connections.filter((c) => c.reading && !c.problem).map((c) => c.id);
  const [progress, setProgress] = useState<Progress>(() => Object.fromEntries(unfinished.map((id) => [id, 0])));
  const mounted = useRef(false);
  const running = useRef(new Set<string>());
  const pending = useRef(unfinished);

  const follow = useCallback(
    async (id: string) => {
      if (running.current.has(id)) return;
      running.current.add(id);
      try {
        while (mounted.current) {
          const result = await readConnectionAction(id);
          if (!result.ok) {
            toast.error(result.error);
            break;
          }
          const { done, waitMs, read, connection } = result.data;
          if (done) {
            if (!connection.problem) toast.success(t("Lectura terminada", "All caught up"));
            break;
          }
          setProgress((all) => ({ ...all, [id]: read }));
          await pause(waitMs);
        }
      } catch {
        if (mounted.current) toast.error(t("Se ha cortado la lectura. Comprueba tu conexión y vuelve a intentarlo.", "The update was interrupted. Check your connection and try again."));
      } finally {
        running.current.delete(id);
        setProgress((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
      }
    },
    [t],
  );

  useEffect(() => {
    mounted.current = true;
    for (const id of pending.current) void follow(id);
    pending.current = [];
    return () => {
      mounted.current = false;
    };
  }, [follow]);

  const read = useCallback(
    (id: string) => {
      setProgress((all) => ({ ...all, [id]: 0 }));
      void follow(id);
    },
    [follow],
  );
  return { progress, read };
}

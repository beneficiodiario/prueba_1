"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/i18n/provider";
import { toast } from "@/components/ui";
import { todayISO } from "@/lib/dates";
import { routes } from "@/lib/site";

interface SyncResult {
  posted: { name: string; date: string }[];
  more: boolean;
}

async function syncOnce(timeZone: string): Promise<SyncResult> {
  const response = await fetch("/api/recurring/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeZone }) });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as SyncResult;
}

/** Más pasadas serían meses de atraso con cientos de recurrentes: el resto, la próxima vez. */
const MAX_PASSES = 5;

/**
 * Al abrir la aplicación, y si sigue abierta al cambiar de día, apunta lo que tocaba por si la tarea de
 * cada mañana aún no ha pasado. Si no hay nada que se apunte solo, el servidor contesta sin hacer nada.
 */
export function RecurringSync() {
  const { t } = useI18n();
  const router = useRouter();
  const doneOn = useRef<string | null>(null);

  useEffect(() => {
    let running = false;
    async function check() {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      const day = `${todayISO(timeZone)} ${timeZone}`;
      if (running || document.visibilityState !== "visible" || doneOn.current === day) return;
      running = true;
      try {
        const posted: SyncResult["posted"] = [];
        for (let pass = 0, more = true; more && pass < MAX_PASSES; pass++) {
          const result = await syncOnce(timeZone);
          posted.push(...result.posted);
          more = result.more;
        }
        doneOn.current = day;
        if (posted.length === 0) return;
        toast.success(posted.length === 1 ? t(`Se ha apuntado ${posted[0].name}`, `${posted[0].name} has been recorded`) : t(`Se han apuntado ${posted.length} recurrentes`, `${posted.length} recurring items have been recorded`), {
          action: { label: t("Ver", "View"), onClick: () => router.push(routes.recurring) },
        });
        router.refresh();
      } catch {
        // Sin conexión no pasa nada: se vuelve a mirar al volver a la aplicación.
      } finally {
        running = false;
      }
    }
    void check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [router, t]);

  return null;
}
